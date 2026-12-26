import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";
import {Point} from "~/lib/tile-processing/tile3d/shores";

// Which way water runs, and how steeply (#248). Tile units (Mercator meters) unless a name says otherwise.
// Everything here depends on what is near a point only, so that two tiles agree where they meet

/** How far from a waterway its direction still counts: the middle line of a wide river may be in the next tile */
const Reach = 400;
/** The current weakens from here to `Reach`: a lake or the sea stands still away from the river that runs into it */
const FullReach = 180;
/** Waterways are cut into pieces no longer than this */
const PieceLength = 20;
/** Where two waterways meet their directions blend over about this many units */
const Blend = 3;
/** The slope is measured this many meters up and down the stream; the middle one of the three counts */
const SlopeSpans = [15, 30, 45];
/** The steepest slope that is told apart */
const MaxSlope = 0.64;
/** Corners per side of the tile where the flow is worked out; in between it is interpolated */
const GridCells = 128;
/** Land this many units beside flowing water has its flow too, or water at the bank would stand still */
const BankReach = 7;
/** A waterway drawn uphill is turned round: it has to rise by so many meters, and by this share of its length */
const WrongWayRise = 8;
const WrongWaySlope = 0.03;
/** Rising less than this is not even looked at */
const DoubtfulRise = 1;

export interface FlowLine {
	/** Pieces of one waterway of the map have the same */
	id: string;
	points: Point[];
	halfWidth: number;
}

/** What is known of one tile, in the units of the tile in the middle */
export interface WaterOnTile {
	lines: FlowLine[];
	/** Outlines with their holes */
	areas: Point[][][];
}

type GetHeights = (positions: Float64Array) => Promise<Float64Array>;

interface Piece {
	a: Point;
	b: Point;
	/** Downstream, length 1 */
	direction: Point;
	halfWidth: number;
	length: number;
	slope: number;
}

type Bounds = [x0: number, z0: number, x1: number, z1: number];

interface Area {
	rings: Point[][];
	bounds: Bounds;
}

const isInArea = (x: number, z: number, {rings, bounds: [x0, z0, x1, z1]}: Area): boolean =>
	x >= x0 && z >= z0 && x <= x1 && z <= z1 && rings.reduce((inside, ring) => inside !== isInsidePolygon(x, z, ring), false);

/** Meters up from one height to the other. Exactly 0 is the sea or not known */
const getDifference = (from: number, to: number): number => from && to ? to - from : 0;

const smoothstep = (a: number, b: number, v: number): number => {
	const t = Math.min(1, Math.max(0, (v - a) / (b - a)));

	return t * t * (3 - 2 * t);
};

function getSteps(points: Point[], maxLength: number): [Point, Point][] {
	return points.slice(1).flatMap((b, i) => {
		const a = points[i];
		const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxLength);
		const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

		return Array.from({length: count}, (_, k): [Point, Point] => [at(k / count), at((k + 1) / count)]);
	});
}

function getBounds(rings: Point[][]): Bounds {
	const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];

	for (const ring of rings) {
		for (const [x, z] of ring) {
			bounds[0] = Math.min(bounds[0], x);
			bounds[1] = Math.min(bounds[1], z);
			bounds[2] = Math.max(bounds[2], x);
			bounds[3] = Math.max(bounds[3], z);
		}
	}

	return bounds;
}

/** Which areas a waterway runs through, and those that hang together with them: the rest are ponds and stand still */
export function getFlowingAreas(areas: Point[][][], lines: FlowLine[]): boolean[] {
	const bounds = areas.map(getBounds);
	const isIn = (i: number, [x, z]: Point): boolean => isInArea(x, z, {rings: areas[i], bounds: bounds[i]});
	const middles = lines.flatMap(({points}) => getSteps(points, PieceLength).map(([a, b]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
	const isFlowing = areas.map((_, i) => middles.some(p => isIn(i, p)));
	const outlines = areas.map(rings => rings.flatMap(ring => getSteps([...ring, ring[0]], PieceLength).map(([a]) => a)));
	// Pieces of a river that lie side by side touch, those of two tiles overlap
	const nudges: Point[] = [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
	const touches = (i: number, j: number): boolean =>
		bounds[i][0] <= bounds[j][2] + 1 && bounds[j][0] <= bounds[i][2] + 1 &&
		bounds[i][1] <= bounds[j][3] + 1 && bounds[j][1] <= bounds[i][3] + 1 &&
		outlines[i].some(([x, z]) => nudges.some(([u, v]) => isIn(j, [x + u, z + v])));
	const todo = areas.map((_, i) => i).filter(i => isFlowing[i]);

	while (todo.length > 0) {
		const i = todo.pop();

		areas.forEach((_, j) => {
			if (!isFlowing[j] && (touches(i, j) || touches(j, i))) {
				isFlowing[j] = true;
				todo.push(j);
			}
		});
	}

	return isFlowing;
}

export default class WaterFlow {
	/** x and z downstream, as long as there is a current (0 to 1), then the slope: one meter down per so many along */
	private readonly known: Map<number, [number, number, number]> = new Map();
	private readonly flowing: Area[];
	private readonly still: Area[];

	private constructor(private readonly pieces: Piece[], areas: Point[][][], lines: FlowLine[], private readonly size: number) {
		const isFlowing = getFlowingAreas(areas, lines);

		const all = areas.map((rings): Area => ({rings, bounds: getBounds(rings)}));

		this.flowing = all.filter((_, i) => isFlowing[i]);
		this.still = all.filter((_, i) => !isFlowing[i]);
	}

	/**
	 * @param loadAround the eight tiles around this one, asked for only when it matters
	 * @returns null when no water of this tile runs anywhere
	 */
	public static async create(
		own: WaterOnTile,
		loadAround: () => Promise<WaterOnTile[]>,
		getHeights: GetHeights,
		size: number,
		mercatorScale: number
	): Promise<WaterFlow> {
		// An area that goes on in the next tile may have its waterway there
		const goesOn = own.areas.some(rings => {
			const [x0, z0, x1, z1] = getBounds(rings);

			return x0 < 0.5 || z0 < 0.5 || x1 > size - 0.5 || z1 > size - 0.5;
		});

		if (own.lines.length === 0 && !goesOn) {
			return null;
		}

		let around: WaterOnTile[] = goesOn ? await loadAround() : null;
		let lines = [own, ...(around ?? [])].flatMap(tile => tile.lines);

		if (lines.length === 0) {
			return null;
		}

		let rises = await WaterFlow.getRises(lines, getHeights, mercatorScale);

		// Taken as a whole, a waterway drawn the wrong way round stands out from an uneven ground
		if (!around && [...rises.values()].some(({rise}) => rise > DoubtfulRise)) {
			around = await loadAround();
			lines = [own, ...around].flatMap(tile => tile.lines);
			rises = await WaterFlow.getRises(lines, getHeights, mercatorScale);
		}

		lines = lines.map(line => {
			const {rise, length} = rises.get(line.id);

			return rise > WrongWayRise && rise > length * WrongWaySlope ? {...line, points: [...line.points].reverse()} : line;
		});

		const pieces = lines.flatMap(({points, halfWidth}) => getSteps(points, PieceLength).map(([a, b]): Piece => {
			const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

			return {a, b, halfWidth, length, slope: 0, direction: [(b[0] - a[0]) / length, (b[1] - a[1]) / length]};
		})).filter(({a, b}) =>
			Math.max(a[0], b[0]) > -Reach && Math.min(a[0], b[0]) < size + Reach &&
			Math.max(a[1], b[1]) > -Reach && Math.min(a[1], b[1]) < size + Reach
		);

		if (pieces.length === 0) {
			return null;
		}

		await WaterFlow.measureSlopes(pieces, getHeights, mercatorScale);

		return new WaterFlow(pieces, [own, ...(around ?? [])].flatMap(tile => tile.areas), lines, size);
	}

	/** Meters from the first point of every waterway up to its last, all its pieces together */
	private static async getRises(
		lines: FlowLine[],
		getHeights: GetHeights,
		mercatorScale: number
	): Promise<Map<string, {rise: number; length: number}>> {
		const heights = await getHeights(Float64Array.from(lines.flatMap(({points}) => [...points[0], ...points[points.length - 1]])));
		const rises = new Map<string, {rise: number; length: number}>();

		lines.forEach(({id, points}, i) => {
			const sum = rises.get(id) ?? {rise: 0, length: 0};

			sum.rise += getDifference(heights[i * 2], heights[i * 2 + 1]);
			sum.length += points.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - points[k][0], p[1] - points[k][1]), 0) / mercatorScale;
			rises.set(id, sum);
		});

		return rises;
	}

	/** Straight up and down the stream, also over the edge of the tile, so that the next tile finds the same */
	private static async measureSlopes(pieces: Piece[], getHeights: GetHeights, mercatorScale: number): Promise<void> {
		const heights = await getHeights(Float64Array.from(pieces.flatMap(({a, b, direction: [dx, dz]}) => {
			const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

			return SlopeSpans.map(span => span * mercatorScale).flatMap(d => [x - dx * d, z - dz * d, x + dx * d, z + dz * d]);
		})));
		const count = SlopeSpans.length;

		pieces.forEach((piece, i) => {
			const slopes = SlopeSpans.map((span, k) =>
				getDifference(heights[(i * count + k) * 2 + 1], heights[(i * count + k) * 2]) / (span * 2));

			piece.slope = Math.min(MaxSlope, Math.max(0, slopes.sort((p, q) => p - q)[1]));
		});
	}

	/** Strongest where the nearest waterway is; a river counts more than a brook that runs into it */
	private measure(x: number, z: number): [number, number, number] {
		let [sumX, sumZ, slope, total, nearest, beside] = [0, 0, 0, 0, Infinity, Infinity];

		for (const {a, b, direction, halfWidth, length, slope: pieceSlope} of this.pieces) {
			const t = Math.min(length, Math.max(0, (x - a[0]) * direction[0] + (z - a[1]) * direction[1]));
			const distance = Math.hypot(a[0] + direction[0] * t - x, a[1] + direction[1] * t - z);

			if (distance >= Reach) {
				continue;
			}

			const weight = length * halfWidth ** 2 * (1 - (distance / Reach) ** 2) ** 2 / (distance ** 2 + Blend ** 2) ** 2;

			sumX += direction[0] * weight;
			sumZ += direction[1] * weight;
			slope += pieceSlope * weight;
			total += weight;
			nearest = Math.min(nearest, distance);
			beside = Math.min(beside, distance - halfWidth);
		}

		const length = Math.hypot(sumX, sumZ);

		if (length === 0 || !this.isMoving(x, z, beside)) {
			return [0, 0, 0];
		}

		const current = 1 - smoothstep(FullReach, Reach, nearest);

		return [sumX / length * current, sumZ / length * current, slope / total];
	}

	private isMoving(x: number, z: number, besideLine: number): boolean {
		if (this.still.some(area => isInArea(x, z, area))) {
			return false;
		}

		if (besideLine < BankReach || this.flowing.some(area => isInArea(x, z, area))) {
			return true;
		}

		return [0, 1, 2, 3, 4, 5, 6, 7].some(k => {
			const [u, v] = [x + Math.cos(k * Math.PI / 4) * BankReach, z + Math.sin(k * Math.PI / 4) * BankReach];

			return this.flowing.some(area => isInArea(u, v, area));
		});
	}

	private getCorner(i: number, j: number): [number, number, number] {
		const key = i * (GridCells + 1) + j;
		let value = this.known.get(key);

		if (!value) {
			value = this.measure(i * this.size / GridCells, j * this.size / GridCells);
			this.known.set(key, value);
		}

		return value;
	}

	/** At any point of the tile: x and z downstream, 0 to 1 long, and the slope */
	public getAt(x: number, z: number): [number, number, number] {
		const [u, v] = [x, z].map(value => Math.min(GridCells, Math.max(0, value / this.size * GridCells)));
		const [i, j] = [u, v].map(value => Math.min(GridCells - 1, Math.floor(value)));
		const [s, t] = [u - i, v - j];
		const [a, b, c, d] = [this.getCorner(i, j), this.getCorner(i, j + 1), this.getCorner(i + 1, j), this.getCorner(i + 1, j + 1)];

		return <[number, number, number]>[0, 1, 2].map(k => (a[k] * (1 - t) + b[k] * t) * (1 - s) + (c[k] * (1 - t) + d[k] * t) * s);
	}

	/** For the vertices at `position` (x, y, z each): see `Tile3DProjectedGeometry.flowBuffer` */
	public getBuffer(position: ArrayLike<number>): Int8Array {
		const buffer = new Int8Array(position.length / 3 * 4);

		for (let i = 0; i < position.length / 3; i++) {
			const [x, z, slope] = this.getAt(position[i * 3], position[i * 3 + 2]);

			buffer[i * 4] = Math.round(x * 127);
			buffer[i * 4 + 1] = Math.round(z * 127);
			buffer[i * 4 + 2] = Math.round(Math.sqrt(slope) * 127);
		}

		return buffer;
	}
}
