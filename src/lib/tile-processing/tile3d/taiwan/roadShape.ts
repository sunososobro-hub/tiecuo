import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import {Area, close, getArea, getDisc, getPieces, getRings, getStrip, grow, intersect, subtract, unite} from "~/lib/tile-processing/tile3d/taiwan/polygons";
import getRoadNetwork, {
	Arm, getArmPath, getNextNode, getRank, NetworkRoad, Point, RoadNode
} from "~/lib/tile-processing/tile3d/taiwan/roadNetwork";
import getJunctionPaint, {ArmPaint, isShortLink, Paint} from "~/lib/tile-processing/tile3d/taiwan/junctionPaint";
import {Strip} from "~/lib/tile-processing/tile3d/taiwan/dividers";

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
const CellSize = 25;
const DepthReach = 3;

export interface RoadShapeInput {
	roads: NetworkRoad[];
	/** Outlines nothing is paved under */
	walls: Point[][];
	signals: Point[];
	/** Strips between the two halves of a divided road */
	middles: Strip[];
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
	const next = getNextNode(arm, 90);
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
	// Edges filed by row: a line to the north crosses an odd number of them from inside
	const rows = new Map<number, [Point, Point][]>();
	const edges = new Grid<[Point, Point]>();

	for (const ring of getRings(area)) {
		for (let i = 1; i < ring.length; i++) {
			const edge: [Point, Point] = [ring[i - 1], ring[i]];
			const [low, high] = [edge[0][1], edge[1][1]].sort((a, b) => a - b);

			edges.addAround(edge, edge, DepthReach);

			for (let row = Math.floor(low / CellSize); row <= Math.floor(high / CellSize); row++) {
				rows.set(row, rows.get(row) ?? []);
				rows.get(row).push(edge);
			}
		}
	}

	return (x, z) => {
		let sign = -1;
		let distance = DepthReach;

		for (const [[ax, az], [bx, bz]] of rows.get(Math.floor(z / CellSize)) ?? []) {
			if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) {
				sign = -sign;
			}
		}

		for (const [[ax, az], [bx, bz]] of edges.find(x, z, x, z)) {
			const [dx, dz] = [bx - ax, bz - az];
			const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

			distance = Math.min(distance, Math.hypot(ax + dx * t - x, az + dz * t - z));
		}

		return sign * distance;
	};
}

export default function getRoadShape({roads, walls, signals, middles, size}: RoadShapeInput): RoadShape {
	const network = getRoadNetwork(roads, signals);
	const getStrips = (wanted: NetworkRoad[]): Area => wanted.flatMap(({points, halfWidth}) => getStrip(points, halfWidth * 2));
	const middleArea = unite(middles.flatMap(({line, width}) => getStrip(line, width)));
	const joined = roads.filter(({roadClass}) => getRank(roadClass) > 0);
	const big = unite(getStrips(joined.filter(({roadClass}) => getRank(roadClass) === 3)), middleArea);
	const strips = unite(getStrips(joined), middleArea, getArea(getTapers(network)));

	// Corners are only rounded where roads meet: two roads side by side keep what is between them
	const junctions = network.filter(({arms}) => arms.length > 2);
	const reach = unite(junctions.flatMap(({x, z, arms, rank}) => getDisc(
		[x, z], Math.max(...arms.map(arm => Math.hypot(Math.min(arm.near, 15), arm.road.halfWidth))) + (rank === 3 ? BigRadius : SmallRadius) * 1.5
	)));
	const rounded = unite(close(strips, SmallRadius), close(big, BigRadius));
	const isNearJunction = getNearTest(junctions, 40);
	const wallArea = grow(getArea(walls.filter(outline => outline.some(isNearJunction))), WallGap, false);
	const corners = subtract(subtract(intersect(rounded, reach), strips), wallArea);
	const paved = unite(strips, corners);
	const getDepth = createDepthTest(paved);

	const paint = getJunctionPaint(network, (x, z) => getDepth(x, z) > 0, size);
	const cleared = unite(network.filter(({arms, rank}) => arms.length > 2 && rank > 1).flatMap(({arms}) =>
		arms.filter(arm => arm.rank > 1).flatMap(arm => getBareStrip(arm, paint.arms.get(arm)))
	));
	const bare = unite(intersect(grow(corners, 0.2, false), paved), cleared, middleArea);
	// Motorways cross on their own level, or join by a ramp: no edge there either
	const all = unite(paved, getStrips(roads.filter(({roadClass}) => getRank(roadClass) === 0)));

	return {
		bare: getPieces(bare),
		paint: paint.paint,
		outlines: getRings(all),
		network,
		getDepth
	};
}

function getNearTest(nodes: RoadNode[], distance: number): (point: Point) => boolean {
	const grid = new Grid<RoadNode>();

	nodes.forEach(node => grid.add(node, node.x, node.z, node.x, node.z));

	return ([x, z]) => Array.from(grid.find(x - distance, z - distance, x + distance, z + distance))
		.some(node => Math.hypot(node.x - x, node.z - z) < distance);
}
