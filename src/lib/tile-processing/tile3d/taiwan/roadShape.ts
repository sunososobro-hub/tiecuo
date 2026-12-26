import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import {Area, close, getArea, getDisc, getPieces, getRings, getStrip, grow, intersect, subtract, unite} from "~/lib/tile-processing/tile3d/taiwan/polygons";
import getRoadNetwork, {
	Arm, getArmPath, getNextNode, getRank, NetworkRoad, Point, RoadNode
} from "~/lib/tile-processing/tile3d/taiwan/roadNetwork";
import getJunctionPaint, {ArmPaint, isShortLink, Paint} from "~/lib/tile-processing/tile3d/taiwan/junctionPaint";

/**
 * The paved surface of all roads together (issue #197): strips along their lines, rounded corners where they meet, the
 * middle of wide junctions closed, and the part of it on which no lane lines are painted. All sizes are in meters.
 */

/** Radius of the kerb at a corner of two big roads, and at all others */
const BigRadius = 6;
const SmallRadius = 3;
/** Where a road gets narrower it does so over this many meters for each meter */
const TaperRate = 5;
const WallGap = 0.4;
/** The edge line of a big road stops across the mouth of a side street: this far into it */
const MouthReach = 0.6;
const RowSize = 5;
const DepthReach = 3;
/** What is further out of the tile than this is left to the tile next door */
const Overhang = 40;

const isNear = ([x, z]: Point, size: number): boolean => x > -Overhang && z > -Overhang && x < size + Overhang && z < size + Overhang;

export interface RoadShapeInput {
	roads: NetworkRoad[];
	/** Outlines nothing is paved under */
	walls: Point[][];
	signals: Point[];
	/** Outlines, in short pieces, of what lies between the two halves of a divided road */
	middles: Point[][];
	/** Side of the tile; the roads reach some way out of it on all sides, so that neighbors agree */
	size: number;
}

export interface Piece {
	outer: Point[];
	holes: Point[][];
}

export interface RoadShape {
	/** What is paved but has no lines on it, on top of the roads themselves */
	bare: Piece[];
	paint: Paint[];
	/** Closed outlines of what is paved beside the roads: corners and the middle of divided roads */
	fills: Point[][];
	/** Closed lines around everything that is paved */
	outlines: Point[][];
	network: RoadNode[];
	/** Meters to the edge of the paved surface, negative beside it. Not further than 3 either way */
	getDepth(x: number, z: number): number;
}

function getTapers(network: RoadNode[]): Point[][] {
	const tapers: Point[][] = [];

	for (const {arms, x, z} of network) {
		if (arms.length !== 2 || arms[0].dx * arms[1].dx + arms[0].dz * arms[1].dz > -0.9) {
			continue;
		}

		const [narrow, wide] = arms.slice().sort((a, b) => a.road.halfWidth - b.road.halfWidth);
		const step = wide.road.halfWidth - narrow.road.halfWidth;

		if (step < 0.2) {
			continue;
		}

		const {dx, dz, to} = narrow;
		const length = Math.min(step * TaperRate, Math.hypot(to.x - x, to.z - z));
		const at = (along: number, side: number): Point => [x + dx * along - dz * side, z + dz * along + dx * side];

		tapers.push([
			at(-0.5, wide.road.halfWidth), at(length, narrow.road.halfWidth),
			at(length, -narrow.road.halfWidth), at(-0.5, -wide.road.halfWidth)
		]);
	}

	return tapers;
}

/** The part of an arm without lane lines */
function getBareStrip(arm: Arm, paint: ArmPaint | undefined): Area {
	const {node, road} = arm;
	const next = getNextNode(arm, 80, true);
	let from = 0;
	let to = paint?.end ?? arm.near;

	if (!node.isFull) {
		const isThrough = arm.rank === node.rank;

		if (isThrough || arm.near === 0) {
			return [];
		}

		from = Math.max(0, Math.min(...node.arms.filter(({rank}) => rank === node.rank).map(({road: big}) => big.halfWidth)) - MouthReach);
	}

	if (next && isShortLink(arm, next)) {
		to = next.distance;
	}

	const path = to - from > 0.1 ? getArmPath(arm, from, to) : [];

	return path.length > 1 ? getStrip(path, road.halfWidth * 2 + 0.1) : [];
}

/** Meters to the edge of what is paved, negative outside it, up to `DepthReach` either way */
function createDepthTest(area: Area): (x: number, z: number) => number {
	type Edge = [number, number, number, number];
	// Edges filed by row: a line to the north crosses an odd number of them from inside
	const rows = new Map<number, Edge[]>();
	/** And by the squares they come close to */
	const cells = new Map<number, Edge[]>();
	const file = (map: Map<number, Edge[]>, key: number, edge: Edge): void => {
		const list = map.get(key);

		if (!list) {
			map.set(key, [edge]);
		} else if (list[list.length - 1] !== edge) {
			list.push(edge);
		}
	};
	const getKey = (x: number, z: number): number => Math.floor(x / DepthReach) * 100000 + Math.floor(z / DepthReach);

	for (const ring of getRings(area)) {
		for (let i = 1; i < ring.length; i++) {
			const [[ax, az], [bx, bz]] = [ring[i - 1], ring[i]];
			const edge: Edge = [ax, az, bx, bz];
			const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / DepthReach);

			for (let row = Math.floor(Math.min(az, bz) / RowSize); row <= Math.floor(Math.max(az, bz) / RowSize); row++) {
				file(rows, row, edge);
			}

			for (let j = 0; j <= steps; j++) {
				const [x, z] = [ax + (bx - ax) * j / steps, az + (bz - az) * j / steps];

				for (let n = 0; n < 9; n++) {
					file(cells, getKey(x + (n % 3 - 1) * DepthReach, z + (Math.floor(n / 3) - 1) * DepthReach), edge);
				}
			}
		}
	}

	return (x, z) => {
		let sign = -1;
		let distance = DepthReach;

		for (const [ax, az, bx, bz] of rows.get(Math.floor(z / RowSize)) ?? []) {
			if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) {
				sign = -sign;
			}
		}

		for (const [ax, az, bx, bz] of cells.get(getKey(x, z)) ?? []) {
			const [dx, dz] = [bx - ax, bz - az];
			const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

			distance = Math.min(distance, Math.hypot(ax + dx * t - x, az + dz * t - z));
		}

		return sign * distance;
	};
}

/** A line cut down to the part that passes a place, with whole segments */
function getNearPart(points: Point[], x: number, z: number, reach: number): Point[] {
	let [first, last] = [-1, -1];

	for (let i = 1; i < points.length; i++) {
		const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];

		if (Math.min(ax, bx) < x + reach && Math.max(ax, bx) > x - reach && Math.min(az, bz) < z + reach && Math.max(az, bz) > z - reach) {
			first = first === -1 ? i - 1 : first;
			last = i;
		}
	}

	return first === -1 ? [] : points.slice(first, last + 1);
}

/** What has to be paved between the roads around one junction to give it round corners and no holes */
function getCorners({x, z, arms, rank, isFull}: RoadNode, roads: Grid<NetworkRoad>, middles: Grid<Point[]>, walls: Grid<Point[]>): Area {
	const radius = rank === 3 ? BigRadius : SmallRadius;
	const reach = Math.max(...arms.map(arm => Math.hypot(Math.min(arm.near, 15), arm.road.halfWidth))) + radius * 1.5;
	const outer = reach + radius * 2;
	const around: [number, number, number, number] = [x - outer, z - outer, x + outer, z + outer];
	const strips: Area[] = [[], []];

	for (const {points, halfWidth, roadClass} of roads.find(...around)) {
		const part = getNearPart(points, x, z, outer + halfWidth);

		if (part.length > 1) {
			strips[getRank(roadClass) === 3 ? 1 : 0].push(...getStrip(part, halfWidth * 2));
		}
	}

	strips[1].push(...getArea(Array.from(middles.find(...around))));

	const all = unite(...strips);
	const rounded = unite(close(all, SmallRadius), rank === 3 && strips[1].length > 0 ? close(unite(strips[1]), BigRadius) : []);
	const filled = subtract(intersect(rounded, getDisc([x, z], reach)), all);
	// Where a side street ends, the far side of the big road stays as it is
	const mouths = isFull ? [] : arms.filter(arm => arm.rank < rank);
	const corners = mouths.length === 0 ? filled : getPieces(filled).filter(({outer: outline}) => mouths.some(({dx, dz}) =>
		outline.reduce((sum, [px, pz]) => sum + (px - x) * dx + (pz - z) * dz, 0) > 0)).flatMap(({outer: outline}) => getArea([outline]));
	const outlines = corners.length === 0 ? [] : Array.from(walls.find(x - reach, z - reach, x + reach, z + reach));

	// A hair's breadth over the roads, which rounding would leave open between them
	return grow(outlines.length === 0 ? corners : subtract(corners, grow(getArea(outlines), WallGap, false)), 0.01, false);
}

export default function getRoadShape({roads, walls, signals, middles, size}: RoadShapeInput): RoadShape {
	const network = getRoadNetwork(roads, signals);
	const getStrips = (wanted: NetworkRoad[]): Area => wanted.flatMap(({points, halfWidth}) => getStrip(points, halfWidth * 2));
	const middleArea = getArea(middles);
	const joined = roads.filter(({roadClass}) => getRank(roadClass) > 0);
	const roadGrid = new Grid<NetworkRoad>();
	const wallGrid = new Grid<Point[]>();
	const middleGrid = new Grid<Point[]>();

	joined.forEach(road => road.points.slice(1).forEach((b, i) => roadGrid.addAround(road, [road.points[i], b], road.halfWidth)));
	middles.forEach(outline => middleGrid.addAround(outline, outline, 0));
	walls.filter(outline => outline.length > 2).forEach(outline => wallGrid.addAround(outline, outline, WallGap));

	// Corners are only rounded where roads meet: two roads side by side keep what is between them
	const corners = network.filter(({arms, x, z}) => arms.length > 2 && isNear([x, z], size))
		.flatMap(node => getCorners(node, roadGrid, middleGrid, wallGrid));
	const paved = unite(getStrips(joined), middleArea, getArea(getTapers(network)), corners);
	const getDepth = createDepthTest(paved);

	const paint = getJunctionPaint(network, (x, z) => getDepth(x, z) > 0, size);
	const cleared = unite(network.filter(({arms, rank}) => arms.length > 2 && rank > 1).flatMap(({arms}) =>
		arms.filter(arm => arm.rank > 1).flatMap(arm => getBareStrip(arm, paint.arms.get(arm)))
	));
	const bare = intersect(unite(grow(unite(corners), 0.2, false), cleared, middleArea), paved);
	// Motorways cross on their own level, or join by a ramp: no edge there either
	const motorways = getStrips(roads.filter(({roadClass}) => getRank(roadClass) === 0));

	return {
		bare: getPieces(bare),
		paint: paint.paint,
		fills: [...getPieces(unite(corners)).map(({outer}) => outer), ...middles].map(outline => [...outline, outline[0]]),
		outlines: getRings(motorways.length > 0 ? unite(paved, motorways) : paved),
		network,
		getDepth
	};
}
