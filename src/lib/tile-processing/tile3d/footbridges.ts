import {addPieces, FootbridgeRules, Line, PieceFlags, Point} from "~/lib/tile-processing/tile3d/bridges";

// Which paths go over a bridge of their own (#1160), from the layer `bridge` of the map tiles. How high they go is in
// `bridges.ts`. Knows nothing of the game, meant to move to mapmoor with it

export interface PathLine extends Line {
	descriptor: Line['descriptor'] & {
		type?: string; pathClass?: string; pathMaterial?: string; surface?: string; lanesForward?: number; lanesBackward?: number;
	};
}

export interface PavedArea {descriptor: {type: string}; rings: {nodes: Point[]}[]}

const FootPaths = ['footway', 'cycleway'];
const Driven = ['roadway', 'railway', 'tramway'];
/** Meters: a path that ends this near to a bridge comes onto it */
const JoinReach = 0.5;
/** Meters: what touches a bridge this near to where it is on the ground does not go below it */
const EndReach = 2;
/** Meters beside a road bridge: a path there belongs to that bridge and does not rise by itself */
const BesideReach = 3;
const BesideStep = 8;
const LaneWidth = 3;
/** Meters: a paved area no further than this from the line of a bridge is the outline of that bridge */
const OutlineReach = 4;

/** Where the nearest place of a line is: the number of the stretch and the share of the way along it */
export function getNearest(nodes: Point[], {x, y}: Point): {i: number; t: number; distance: number} {
	let nearest = {i: 0, t: 0, distance: Infinity};

	for (let i = 0; i < nodes.length - 1; i++) {
		const [a, b] = [nodes[i], nodes[i + 1]];
		const [dx, dy] = [b.x - a.x, b.y - a.y];
		const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
		const distance = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);

		if (distance < nearest.distance) {
			nearest = {i, t, distance};
		}
	}

	return nearest;
}

const getLength = (nodes: Point[]): number => nodes.slice(1).reduce((sum, {x, y}, i) => sum + Math.hypot(x - nodes[i].x, y - nodes[i].y), 0);

/** Whether the line is crossed by the other, away from its two ends */
function isCrossed(nodes: Point[], other: Point[], reach: number): boolean {
	const [first, last] = [nodes[0], nodes[nodes.length - 1]];

	return nodes.slice(1).some((b, i) => {
		const a = nodes[i];

		return other.slice(1).some((d, j) => {
			const c = other[j];
			const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y];
			const area = ux * vy - uy * vx;
			const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / area;
			const s = ((c.x - a.x) * uy - (c.y - a.y) * ux) / area;
			const [x, y] = [a.x + ux * t, a.y + uy * t];

			return area !== 0 && t >= 0 && t <= 1 && s >= 0 && s <= 1 &&
				Math.hypot(x - first.x, y - first.y) > reach && Math.hypot(x - last.x, y - last.y) > reach;
		});
	});
}

/** Meters: what the lanes of the road need, where the map gives it less */
const getHalf = ({descriptor: {width, lanesForward = 0, lanesBackward = 0}}: PathLine): number =>
	Math.max(width || 6, (lanesForward + lanesBackward) * LaneWidth) / 2;

/** Whether most of the path runs along a bridge for cars. `line`: the road itself */
export function isBeside(nodes: Point[], roads: {nodes: Point[]; line: PathLine}[], scale: number): boolean {
	let [all, beside] = [0, 0];

	for (let i = 0; i < nodes.length - 1; i++) {
		const [a, b] = [nodes[i], nodes[i + 1]];
		const count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / (BesideStep * scale)));

		for (let j = 0; j < count; j++) {
			const t = (j + 0.5) / count;
			const at = {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t};

			all++;
			beside += roads.some(road => getNearest(road.nodes, at).distance < (getHalf(road.line) + BesideReach) * scale) ? 1 : 0;
		}
	}

	return beside * 2 > all;
}

const createInside = (tileSize: number) => ({x, y}: Point): boolean => x > 0 && y > 0 && x < tileSize && y < tileSize;

/**
 * The bridges that are no culverts. Those that hang together count as one, and one that goes on in the next tile is as long as
 * it likes: both tiles have to come to the same answer
 */
export function getLong(bridges: Line[], tileSize: number, least: number): Line[] {
	const isInside = createInside(tileSize);
	const groups = new Map<string, {length: number; isLong: boolean}>();

	for (const {nodes} of bridges) {
		const keys = nodes.map(({x, y}) => `${x.toFixed(1)} ${y.toFixed(1)}`);
		const joined = new Set(keys.map(key => groups.get(key)).filter(Boolean));
		const group = {
			length: getLength(nodes) + [...joined].reduce((sum, {length}) => sum + length, 0),
			isLong: !nodes.every(isInside) || [...joined].some(({isLong}) => isLong)
		};

		for (const [key, old] of groups) {
			if (joined.has(old)) {
				groups.set(key, group);
			}
		}

		keys.forEach(key => groups.set(key, group));
	}

	return bridges.filter(({nodes: [{x, y}]}) => {
		const {length, isLong} = groups.get(`${x.toFixed(1)} ${y.toFixed(1)}`);

		return isLong || length >= least;
	});
}

/**
 * The footbridges of one tile, written as `getRoadBridges` writes those for cars, and which lines and paved areas are on them:
 * these are not painted on the ground or the water below. Stairs stay on the ground
 */
export default function getFootbridges(
	bridges: Line[], polylines: PathLine[], areas: PavedArea[], tileSize: number, scale: number, rules: FootbridgeRules
): {pieces: Float32Array; isRaised: (line: PathLine) => boolean; isOutline: (area: PavedArea) => boolean} {
	const getId = ({osmReference}: Line): number => osmReference?.id;
	const layers = new Map(bridges.map(bridge => [getId(bridge), bridge.descriptor.bridgeLayer || 1]));
	const paths = polylines.filter(({descriptor}) => descriptor.type === 'path');
	const driven = paths.filter(({descriptor}) => Driven.includes(descriptor.pathType));
	// a road has the ids of its sidewalks
	const drivenIds = new Set(driven.map(getId));
	const isStairs = ({descriptor}: PathLine): boolean => descriptor.pathClass === 'steps';
	const ways = new Map(paths
		.filter(line => FootPaths.includes(line.descriptor.pathType) && !isStairs(line) && layers.has(getId(line)) && !drivenIds.has(getId(line)))
		.map(line => [getId(line), line]));
	const roadBridges = driven
		.filter(line => line.descriptor.pathType === 'roadway' && layers.has(getId(line)))
		.map(line => ({nodes: line.nodes, line}));
	const isInside = createInside(tileSize);
	let chosen = bridges.filter(bridge => ways.has(getId(bridge)) && bridge.nodes.length > 1 && !isBeside(bridge.nodes, roadBridges, scale));

	chosen = getLong(chosen, tileSize, rules.minLength * scale);

	const ids = new Set(chosen.map(getId));
	const ground = paths.filter(line => !layers.has(getId(line)) && !isStairs(line));
	const streams = polylines.filter(({descriptor}) => descriptor.type === 'waterway');
	const out: number[] = [];
	// As wide as its outline, where the map has one
	const outlines = new Set<PavedArea>();
	const widths = new Map<number, number>();

	for (const area of areas.filter(({descriptor}) => descriptor.type === 'pavement')) {
		for (const {nodes, osmReference} of chosen) {
			const reach = Math.max(...area.rings[0].nodes.map(node => getNearest(nodes, node).distance));

			if (reach < OutlineReach * scale) {
				outlines.add(area);
				widths.set(osmReference.id, reach * 2);
			}
		}
	}

	for (const bridge of chosen) {
		const {nodes} = bridge;
		const {descriptor} = ways.get(getId(bridge));
		const layer = layers.get(getId(bridge));
		const width = Math.max(rules.minWidth * scale, (descriptor.width || 0) * scale, widths.get(getId(bridge)) ?? 0);
		const isWood = descriptor.surface === 'wood' || descriptor.pathMaterial === 'wood';
		// what the map does not say stands as before; older tiles say nothing
		const isHung = bridge.descriptor.bridgeStructure === 'suspension';
		const kind = PieceFlags.Foot | (isWood ? PieceFlags.Wood : 0) | (isHung ? PieceFlags.Hung : 0);
		const last = nodes.length - 1;
		// Where paths on the ground come in, along the line
		const landings = new Set<number>();

		for (const {nodes: other} of ground) {
			other.forEach((node, i) => {
				const {i: at, t, distance} = isInside(node) ? getNearest(nodes, node) : {i: 0, t: 0, distance: Infinity};

				if (distance < JoinReach * scale) {
					const place = at + t;
					const isEnd = [nodes[0], nodes[last]].findIndex(({x, y}) => Math.hypot(x - node.x, y - node.y) < EndReach * scale);

					if (isEnd !== -1) {
						landings.add(isEnd * last);
					} else if (i === 0 || i === other.length - 1) {
						landings.add(place);
					}
				}
			});
		}

		const places = [...new Set([0, ...landings, last])].sort((a, b) => a - b);

		for (let k = 0; k < places.length - 1; k++) {
			const [from, to] = [places[k], places[k + 1]];
			const getAt = (place: number): Point => {
				const [a, b] = [nodes[Math.floor(place)], nodes[Math.min(last, Math.floor(place) + 1)]];

				return {x: a.x + (b.x - a.x) * (place % 1), y: a.y + (b.y - a.y) * (place % 1)};
			};
			const part = [getAt(from), ...nodes.filter((_, i) => i > from && i < to), getAt(to)];
			const reach = EndReach * scale;
			const isOverRoad = driven.some(road => (layers.get(getId(road)) ?? 0) < layer && isCrossed(part, road.nodes, reach));

			addPieces(out, part, layer, width, kind |
				(isOverRoad ? PieceFlags.OverRoad : 0) |
				(streams.some(stream => isCrossed(part, stream.nodes, reach)) ? PieceFlags.OverWater : 0) |
				(landings.has(from) ? PieceFlags.LandStart : 0) | (landings.has(to) ? PieceFlags.LandEnd : 0), tileSize);
		}
	}

	return {
		pieces: new Float32Array(out),
		isRaised: line => line.descriptor.type === 'path' && ids.has(getId(line)),
		isOutline: area => outlines.has(area)
	};
}

/** Which share of a stretch of deck has a railing: where one would fall more than `least` */
export function getRailSpan(dropA: number, dropB: number, least: number): [number, number] | null {
	if (Math.max(dropA, dropB) <= least) {
		return null;
	}

	const t = (least - dropA) / (dropB - dropA);

	return dropA <= least ? [t, 1] : dropB <= least ? [0, t] : [0, 1];
}
