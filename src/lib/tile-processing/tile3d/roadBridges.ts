import {addPieces, BridgeRules, DeckPaint, Line, PieceFlags, Point} from "~/lib/tile-processing/tile3d/bridges";
import {getLong, getNearest, isBeside, PathLine, PavedArea} from "~/lib/tile-processing/tile3d/footbridges";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {getRoadUV} from "~/lib/tile-processing/tile3d/utils";

// Which roads go over a bridge of their own (#686), from the layer `bridge` of the map tiles, and what is left of them on the
// ground. How high they go is in `bridges.ts`. Knows nothing of the game, meant to move to mapmoor with it

/** Meters of road that stay on the ground at an end where other roads go on: the ramp covers them, and the junction keeps its shape */
const StubLength = 6;
/** Meters: a road that comes this near to the end of a bridge goes on from it */
const EndReach = 0.5;
/** Meters beside the road: a paved area with all its corners no further out is the outline of the bridge, walks and all */
const OutlineReach = 12;
const OutlineStep = 8;

interface RoadLine extends PathLine {
	descriptor: PathLine['descriptor'] & {
		side?: string; isRoadwayMarked?: boolean; hasCenterLine?: boolean;
	};
}

export interface RoadBridges {
	/** As `addPieces` writes them */
	pieces: Float32Array;
	/** Roads and what runs beside them on the same bridge */
	isRaised: (line: Line) => boolean;
	isOutline: (area: PavedArea) => boolean;
	/** The lines of the tile that are painted on the ground: the raised ones only at the ends where others go on */
	toGround: <T extends Line>(lines: T[]) => T[];
	/** Is this place below a deck */
	isBelow: (at: Point) => boolean;
}

const getId = ({osmReference}: Line): number => osmReference?.id;
const getPaint = ({descriptor, osmReference}: RoadLine): DeckPaint => {
	const {lanesForward = 1, lanesBackward = 1, hasCenterLine, isRoadwayMarked, pathMaterial} = descriptor;
	const {minX, maxX} = getRoadUV(lanesForward, lanesBackward, osmReference?.id ?? 0, hasCenterLine !== false);
	const {AsphaltRoad, AsphaltUnmarkedRoad, ConcreteRoad, ConcreteUnmarkedRoad} = ProjectedTextures;
	const [marked, plain] = pathMaterial === 'concrete' ? [ConcreteRoad, ConcreteUnmarkedRoad] : [AsphaltRoad, AsphaltUnmarkedRoad];

	return {walkLeft: 0, walkRight: 0, minU: minX, maxU: maxX, material: isRoadwayMarked === false ? plain : marked};
};

/** The first `length` of the line */
function getStart<T extends Point>(nodes: T[], length: number): T[] {
	const kept = [nodes[0]];

	for (let i = 1, rest = length; i < nodes.length; i++) {
		const [a, b] = [nodes[i - 1], nodes[i]];
		const size = Math.hypot(b.x - a.x, b.y - a.y);

		if (size >= rest) {
			return [...kept, {...b, x: a.x + (b.x - a.x) * rest / size, y: a.y + (b.y - a.y) * rest / size}];
		}

		kept.push(b);
		rest -= size;
	}

	return kept;
}

function isInRing({x, y}: Point, nodes: Point[]): boolean {
	let isInside = false;

	for (let i = 0, j = nodes.length - 1; i < nodes.length; j = i++) {
		const [a, b] = [nodes[i], nodes[j]];

		if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) {
			isInside = !isInside;
		}
	}

	return isInside;
}

export const isInWater = (at: Point, areas: PavedArea[]): boolean => areas.some(({descriptor, rings}) =>
	descriptor.type === 'water' && rings.filter(({nodes}) => isInRing(at, nodes)).length % 2 === 1
);

export default function getRoadBridges(
	bridges: Line[], polylines: RoadLine[], areas: PavedArea[], tileSize: number, scale: number, rules: BridgeRules
): RoadBridges {
	const layers = new Map(bridges.map(bridge => [getId(bridge), bridge.descriptor.bridgeLayer || 1]));
	const paths = polylines.filter(({descriptor}) => descriptor.type === 'path');
	const roads = paths.filter(({descriptor}) => descriptor.pathType === 'roadway');
	const over = new Map(roads.filter(line => layers.has(getId(line))).map(line => [getId(line), line]));
	const chosen = getLong(bridges.filter(bridge => over.has(getId(bridge)) && bridge.nodes.length > 1), tileSize, rules.minLength * scale);
	const ids = new Set(chosen.map(getId));
	const out: number[] = [];
	const paints = new Map<number, DeckPaint>();

	for (const id of ids) {
		paints.set(id, getPaint(over.get(id)));
	}

	// Sidewalks and cycleways that the road itself has: lines with its id, as wide as both sides and the road between
	for (const line of paths) {
		const paint = paints.get(getId(line));

		if (paint && line.descriptor.pathType !== 'roadway') {
			const wide = Math.max(0, (line.descriptor.width || 0) - (over.get(getId(line)).descriptor.width || 6)) / 2 * scale;

			paint.walkLeft = line.descriptor.side === 'right' ? paint.walkLeft : Math.max(paint.walkLeft, wide);
			paint.walkRight = line.descriptor.side === 'left' ? paint.walkRight : Math.max(paint.walkRight, wide);
		}
	}

	const raised = chosen.map(bridge => ({
		id: getId(bridge), nodes: bridge.nodes, line: over.get(getId(bridge)), half: (over.get(getId(bridge)).descriptor.width || 6) / 2 * scale
	}));

	// What people walk on beside the road goes up with it (#1160 leaves these alone)
	const walks = new Map(paths
		.filter(line => !paints.has(getId(line)) && layers.has(getId(line)) && ['footway', 'cycleway'].includes(line.descriptor.pathType) &&
			line.descriptor.pathClass !== 'steps')
		.map(line => [getId(line), line]));

	for (const bridge of bridges) {
		const id = getId(bridge);

		if (walks.has(id) && bridge.nodes.length > 1 && isBeside(bridge.nodes, raised, scale)) {
			ids.add(id);
			addPieces(out, bridge.nodes, layers.get(id), Math.max(2, walks.get(id).descriptor.width || 0) * scale, PieceFlags.Foot | PieceFlags.Beside, tileSize);
		}
	}

	const isRaised = (line: Line): boolean => ids.has(getId(line)) && (line as RoadLine).descriptor.type === 'path';
	const ground = roads.filter(line => !isRaised(line));
	const goesOn = ({x, y}: Point): boolean => ground.some(({nodes}) =>
		nodes.some(node => Math.hypot(node.x - x, node.y - y) < EndReach * scale)
	);

	// Between two bridges that meet on the ground both come down
	for (const {id, nodes, half} of raised) {
		addPieces(out, nodes, layers.get(id), half * 2,
			(goesOn(nodes[0]) ? PieceFlags.LandStart : 0) | (goesOn(nodes[nodes.length - 1]) ? PieceFlags.LandEnd : 0), tileSize, paints.get(id));
	}

	const getGap = (nodes: Point[], at: Point): number => getNearest(nodes, at).distance;
	const outlines = new Set(areas.filter(({descriptor, rings: [ring]}) =>
		descriptor.type === 'pavement' && raised.length > 0 &&
		ring.nodes.every(node => raised.some(({nodes, half}) => getGap(nodes, node) < half + OutlineReach * scale)) &&
		raised.some(({nodes}) => {
			let [all, inside] = [0, 0];

			nodes.slice(1).forEach((b, i) => {
				const a = nodes[i];
				const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (OutlineStep * scale));

				for (let j = 0; j < count; j++) {
					const at = {x: a.x + (b.x - a.x) * (j + 0.5) / count, y: a.y + (b.y - a.y) * (j + 0.5) / count};

					if (at.x > 0 && at.y > 0 && at.x < tileSize && at.y < tileSize) {
						all++;
						inside += isInRing(at, ring.nodes) ? 1 : 0;
					}
				}
			});

			// a square below a viaduct has only a bit of it above
			return inside * 2 > all;
		})
	));

	return {
		pieces: new Float32Array(out),
		isRaised,
		isOutline: area => outlines.has(area),
		toGround: lines => lines.flatMap(line => {
			if (!isRaised(line)) {
				return [line];
			}

			// Paths end where the bridge begins, only roads have junctions
			if (!paints.has(getId(line)) || line.nodes.length < 2) {
				return [];
			}

			const {nodes} = line;
			const length = nodes.slice(1).reduce((sum, {x, y}, i) => sum + Math.hypot(x - nodes[i].x, y - nodes[i].y), 0);
			const stub = Math.min(StubLength * scale, length / 3);
			const parts = [];

			if (goesOn(nodes[0])) {
				parts.push({...line, nodes: getStart(nodes, stub)});
			}

			if (goesOn(nodes[nodes.length - 1])) {
				parts.push({...line, nodes: getStart([...nodes].reverse(), stub).reverse()});
			}

			return parts;
		}),
		isBelow: at => raised.some(({nodes, half}) => getGap(nodes, at) < half)
	};
}
