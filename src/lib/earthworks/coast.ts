import {CellSize, getCornerWeights, LevelSquares, TileCells} from "~/lib/earthworks/grid";
import SeaShare, {Rings, smoothstep} from "~/lib/earthworks/seaShare";

/**
 * How the land meets the sea (#780). The sea is level, wherever the map draws it; a quay is level too and higher, and
 * ends in a wall (`tile3d/quayWalls`); any other shore goes down to the water. The heights we have are one number every
 * 38 m and know nothing of all this. Everything goes by what the map draws, never by where it is. Mercator meters in
 * the tile unless a name says otherwise
 */

/** Heights above the sea, which is 0 in the survey. Meters */
export const QuayTop = 2;
/** The ground below the water, so that it does not show through it */
export const BedDepth = 0.15;
/** So far from the water a quay is level, as its concrete goes (tile3d/quays.ts); then it meets the land again. Meters */
const QuayWidth = 30;
const QuayBank = 24;
/** No quay is cut into a hill: land higher than this stays, [beside the water, behind the quay]. Meters */
const HillFrom = [9, 6];
/** So much higher it stays altogether */
const HillOver = 3;
/** The survey is wrong about the first meters behind the water, there the hill may begin only slowly. Meters */
const HillNear = 8;
/** Any other shore is as high as the survey says from here on. Meters: what the map of a tile has beyond its edge */
const ShoreBank = 8.5;
/** A shore this near to a harbour of the map is a quay. Meters */
const Beside = 3;
/** Water higher than this is a lake or a river, however wide: [all of the sea, none of it]. Meters */
const OpenGate = [3, 5];
/** In a basin the survey has the quays and the hills around it on the water too */
const BasinGate = [6, 10];
/** How far from the shore anything changes */
const ReachMeters = QuayWidth + QuayBank;
/** The share of made ground a changed shore has: so little that plants stay, but the neighbor tile knows of it */
export const CoastShare = 0.05;

/** Goes along with `EarthworksBuffers` where there are quays */
export interface WallBuffers {
	/** As its `index`, for the cells with the wall of a quay in them */
	wallIndex: Int16Array;
	/** For each corner how far the ground is drawn aside to the wall, x and z, and how far down. `WallUnit` */
	walls: Int16Array;
}

/** Numbers in `walls` for one Mercator meter */
export const WallUnit = 256;

/** A corner of the ground as it is drawn: see `Coast.getLevel` */
export interface CoastCorner {
	/** What to add to the height of the untouched land */
	change: number;
	isSea: boolean;
	/** From here to the wall, for the corners on both sides of it */
	toWall: [x: number, z: number];
	/** Out on the water beside a wall `change` is that of the quay, for what lies on its edge; the ground is so much lower */
	drop: number;
}

type Point = [x: number, z: number];

export interface CoastSource {
	/** Outlines of all water without what is built over it, holes too, with that of the tiles around */
	water: Rings;
	basins: Rings;
	/** Ports, breakwaters */
	ports: Rings;
	/** Piers, and roads that cross the water: they stand on walls */
	decks: Rings;
	/** Of the untouched land */
	getNatural: (x: number, z: number) => number;
	/** Mercator meters in a meter */
	scale: number;
}

export interface Edge {
	a: Point;
	b: Point;
	isQuay: boolean;
}

/** What is known of a place at the shore */
interface Place {
	/** To the water's edge, above 0 on land */
	distance: number;
	/** Is the nearest edge a wall */
	isQuay: boolean;
	/** To the nearest place on that edge */
	toEdge: Point;
	/** 0 to 1: level with the quays */
	quay: number;
	/** 0 to 1: does the water here belong to the sea */
	sea: number;
	natural: number;
}

const Size = CellSize * TileCells;
const Squares = LevelSquares[0];
const SmallCell = CellSize / 4;
/**
 * So far out on the water the ground still counts as high as the quay, or what lies along its edge would lean: no square
 * of any level that touches the land reaches further. The ground is not drawn there, see `CoastCorner.drop`
 */
const Margin = CellSize / LevelSquares[LevelSquares.length - 1] * 1.45;
/** Cells around the tile that are known too */
const Around = 1;
/** The ground ends so far behind the face of the wall, or the two would show through each other. Meters */
const BehindWall = 0.3;
/** As far as one wades out from any other bank, and a bit. Meters */
const WallWater = 3;
/** Pieces of an edge are no longer than this, so that each is a quay or not. Meters */
const PieceLength = 10;

/** To the nearest place on an edge. Asked some hundred thousand times for a tile: one list for all answers */
const way: Point = [0, 0];

function findWay(x: number, z: number, {a, b}: {a: Point; b: Point}): number {
	const dx = b[0] - a[0];
	const dz = b[1] - a[1];
	const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));

	way[0] = a[0] + dx * t - x;
	way[1] = a[1] + dz * t - z;

	return Math.sqrt(way[0] * way[0] + way[1] * way[1]);
}

/** Outlines, asked again and again how far away they are */
class Outlines<T extends {a: Point; b: Point}> {
	private readonly buckets: Map<number, T[]> = new Map();
	private readonly rows: Map<number, number[]> = new Map();

	/** @param reach longer distances come as `reach` */
	public constructor(private readonly edges: T[], public readonly reach: number) {
		const clamp = (v: number): number => Math.max(-Around - 2, Math.min(TileCells + Around + 1, Math.floor(v / CellSize)));

		for (const edge of edges) {
			const [[ax, az], [bx, bz]] = [edge.a, edge.b];
			const outside = (Around + 2) * CellSize;

			if (
				Math.max(ax, bx) + reach < -outside || Math.min(ax, bx) - reach > Size + outside ||
				Math.max(az, bz) + reach < -outside || Math.min(az, bz) - reach > Size + outside
			) {
				continue;
			}

			for (let i = clamp(Math.min(ax, bx) - reach); i <= clamp(Math.max(ax, bx) + reach); i++) {
				for (let j = clamp(Math.min(az, bz) - reach); j <= clamp(Math.max(az, bz) + reach); j++) {
					const key = i * 1000 + j;

					if (!this.buckets.has(key)) {
						this.buckets.set(key, []);
					}

					this.buckets.get(key).push(edge);
				}
			}
		}
	}

	/** By small cells: the few edges one of which is the nearest to every place in it */
	private readonly nearest: Map<number, T[]> = new Map();

	private getNear(x: number, z: number): T[] | undefined {
		return this.buckets.get(Math.floor(x / CellSize) * 1000 + Math.floor(z / CellSize));
	}

	private getNearest(x: number, z: number): T[] {
		const [i, j] = [Math.floor(x / SmallCell), Math.floor(z / SmallCell)];
		const key = i * 10000 + j;
		let edges = this.nearest.get(key);

		if (!edges) {
			const [middleX, middleZ] = [(i + 0.5) * SmallCell, (j + 0.5) * SmallCell];
			const all = this.getNear(middleX, middleZ) ?? [];
			const distances = all.map(edge => findWay(middleX, middleZ, edge));
			const least = distances.reduce((p, q) => Math.min(p, q), Infinity);

			edges = all.filter((_, k) => distances[k] <= least + SmallCell * Math.SQRT2 + 1e-6);
			this.nearest.set(key, edges);
		}

		return edges;
	}

	public hasNear(x: number, z: number): boolean {
		return this.getNear(x, z) !== undefined;
	}

	public findNearest(x: number, z: number): {distance: number; edge: T | null} {
		let [distance, nearest]: [number, T] = [this.reach, null];

		for (const edge of this.getNearest(x, z)) {
			const away = findWay(x, z, edge);

			if (away < distance) {
				[distance, nearest] = [away, edge];
			}
		}

		return {distance, edge: nearest};
	}

	/** Holes turn it around once more. Places on one line along z are asked for one after the other */
	public isInside(x: number, z: number): boolean {
		let row = this.rows.get(x);

		if (!row) {
			row = [];

			for (const {a, b} of this.edges) {
				if ((a[0] > x) !== (b[0] > x)) {
					row.push(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]));
				}
			}

			row.sort((p, q) => p - q);
			this.rows.set(x, row);
		}

		let count = 0;

		while (count < row.length && row[count] < z) {
			count++;
		}

		return count % 2 === 1;
	}

	/** 0 inside */
	public getDistance(x: number, z: number): number {
		return this.edges.length === 0 ? this.reach : this.isInside(x, z) ? 0 : this.findNearest(x, z).distance;
	}
}

const toEdges = (rings: Rings): {a: Point; b: Point}[] => rings.flatMap(ring => ring.map((a, i) => ({a, b: ring[(i + 1) % ring.length]})))
	.filter(({a, b}) => a[0] !== b[0] || a[1] !== b[1]);

export default class Coast {
	private readonly sea: SeaShare;
	private readonly edges: Edge[];
	private readonly shore: Outlines<Edge>;
	private readonly basins: Outlines<{a: Point; b: Point}>;
	private readonly ports: Outlines<{a: Point; b: Point}>;
	private readonly decks: Outlines<{a: Point; b: Point}>;
	private readonly natural: (x: number, z: number) => number;
	private readonly scale: number;
	/** Small cells with the water below a wall in them */
	private readonly wallCells: Set<number> = new Set();
	/** The lowest land around a corner of the grid of the survey */
	private readonly lowest: Map<number, number> = new Map();
	/** By cell: what is known of the corners of its finest squares, null where nothing changes */
	private readonly cells: Map<number, Place[] | null> = new Map();

	private constructor(source: CoastSource, sea: SeaShare) {
		const {water, basins, ports, decks, getNatural, scale} = source;

		this.sea = sea;
		this.scale = scale;
		this.natural = getNatural;

		const reach = ReachMeters * scale;

		this.basins = new Outlines(toEdges(basins), reach + QuayWidth * scale);
		this.ports = new Outlines(toEdges(ports), reach);
		this.decks = new Outlines(toEdges(decks), reach);
		this.edges = this.getShore(water);
		this.shore = new Outlines(this.edges, reach + CellSize);

		for (const {a, b, isQuay} of this.edges) {
			const toCell = (v: number): number => Math.floor(v / SmallCell);
			const reachOut = WallWater * scale;
			const [fromX, toX] = [toCell(Math.min(a[0], b[0]) - reachOut), toCell(Math.max(a[0], b[0]) + reachOut)];
			const [fromZ, toZ] = [toCell(Math.min(a[1], b[1]) - reachOut), toCell(Math.max(a[1], b[1]) + reachOut)];

			for (let i = fromX; isQuay && i <= toX; i++) {
				for (let j = fromZ; j <= toZ; j++) {
					this.wallCells.add(i * 10000 + j);
				}
			}
		}
	}

	/** @returns null where the tile has no sea */
	public static create(source: CoastSource): Coast | null {
		const {water, decks, basins, scale} = source;

		if (water.length === 0) {
			return null;
		}

		// What crosses the water must not cut a harbour off from the sea
		const sea = new SeaShare([...water, ...decks], basins, Size, scale);

		return sea.isEmpty ? null : new Coast(source, sea);
	}

	/** The water's edge, in pieces */
	private getShore(water: Rings): Edge[] {
		const far = (Around + 2) * CellSize + ReachMeters * this.scale;

		return toEdges(water).flatMap(({a, b}): Edge[] => {
			// Nobody asks what is far away, it only has to be closed
			const isFar = [0, 1].some(k => Math.max(a[k], b[k]) < -far || Math.min(a[k], b[k]) > Size + far);
			const count = isFar ? 1 : Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (PieceLength * this.scale));
			const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

			return Array.from({length: count}, (_, i) => {
				const [x, z] = at((i + 0.5) / count);

				return {a: at(i / count), b: at((i + 1) / count), isQuay: !isFar && this.isBesideHarbour(x, z)};
			});
		});
	}

	private isBesideHarbour(x: number, z: number): boolean {
		return [this.basins, this.ports, this.decks].some(outlines => outlines.getDistance(x, z) <= Beside * this.scale);
	}

	/** How much of the sea there is in the water at a place, or in the water beside it */
	public getSea(x: number, z: number): number {
		const {open, basin} = this.sea.getAt(x, z);

		if (open === 0 && basin === 0) {
			return 0;
		}

		const [i, j] = [Math.floor(x / CellSize), Math.floor(z / CellSize)];
		const [u, v] = [x / CellSize - i, z / CellSize - j];
		const lowest = (this.getLowest(i, j) * (1 - v) + this.getLowest(i, j + 1) * v) * (1 - u) +
			(this.getLowest(i + 1, j) * (1 - v) + this.getLowest(i + 1, j + 1) * v) * u;
		const gate = ([from, to]: number[]): number => 1 - smoothstep(from, to, lowest / this.scale);

		return Math.max(open * gate(OpenGate), basin * gate(BasinGate));
	}

	/** The survey lets hills run out into the water: the lowest corner around counts */
	private getLowest(cornerX: number, cornerZ: number): number {
		const key = cornerX * 1000 + cornerZ;
		let lowest = this.lowest.get(key);

		if (lowest === undefined) {
			lowest = Infinity;

			for (let i = -2; i <= 2; i++) {
				for (let j = -2; j <= 2; j++) {
					lowest = Math.min(lowest, this.natural((cornerX + i) * CellSize, (cornerZ + j) * CellSize));
				}
			}

			this.lowest.set(key, lowest);
		}

		return lowest;
	}

	/** Height of the water, where `getSea` is above 0 */
	public getSurface(x: number, z: number, sea: number = this.getSea(x, z)): number {
		return this.natural(x, z) * (1 - sea);
	}

	public isWater(x: number, z: number): boolean {
		return this.shore.isInside(x, z);
	}

	/** The pieces of the water's edge that are walls, some of them beyond the tile */
	public getQuayEdges(): Edge[] {
		return this.edges.filter(({isQuay, a, b}) => isQuay && this.getSea((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) > 0);
	}

	private measure(x: number, z: number): Place {
		const natural = this.natural(x, z);
		const {distance, edge} = this.shore.findNearest(x, z);
		const isWater = this.shore.isInside(x, z);
		const sea = this.getSea(x, z);
		let quay = 0;

		if (sea > 0 && !isWater && distance < ReachMeters * this.scale) {
			const away = Math.max(
				0,
				distance / this.scale - QuayWidth,
				Math.min(
					this.basins.getDistance(x, z) / this.scale - QuayWidth,
					this.ports.getDistance(x, z) / this.scale,
					this.decks.getDistance(x, z) / this.scale
				)
			);

			const behind = smoothstep(HillNear, QuayWidth, distance / this.scale);
			const hill = HillFrom[0] + (HillFrom[1] - HillFrom[0]) * behind;

			quay = (1 - smoothstep(0, QuayBank, away)) * (1 - smoothstep(hill, hill + HillOver, natural / this.scale)) * sea;
		}

		if (edge) {
			findWay(x, z, edge);
		}

		return {
			distance: isWater ? -distance : distance, isQuay: edge?.isQuay ?? false, toEdge: edge ? [way[0], way[1]] : [0, 0], quay, sea, natural
		};
	}

	/** @param margin see `Margin`. 0 gives the ground as it is drawn */
	private getGround({distance, isQuay, quay, sea, natural}: Place, margin: number = Margin): number {
		const {scale} = this;
		const surface = natural * (1 - sea);

		if (distance < 0) {
			return isQuay && distance > -margin && sea > 0 ? surface + QuayTop * scale * sea : surface - BedDepth * scale * sea;
		}

		const bed = surface - BedDepth * scale * sea;
		const land = bed + (natural - bed) * smoothstep(0, ShoreBank * scale, distance);

		return land + (QuayTop * scale - land) * quay;
	}

	private getCell(cellX: number, cellZ: number): Place[] | null {
		const key = cellX * 1000 + cellZ;

		if (!this.cells.has(key)) {
			this.cells.set(key, this.measureCell(cellX, cellZ));
		}

		return this.cells.get(key);
	}

	private measureCell(cellX: number, cellZ: number): Place[] | null {
		const [x, z] = [cellX * CellSize, cellZ * CellSize];
		const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => [x + i * CellSize, z + j * CellSize]);
		const seas = corners.map(([cx, cz]) => this.getSea(cx, cz));

		if (seas.every(sea => sea === 0)) {
			return null;
		}

		if (!this.shore.hasNear(x + CellSize / 2, z + CellSize / 2)) {
			// Land all over, or the open sea where it is level in the survey too
			if (!this.isWater(x + CellSize / 2, z + CellSize / 2) || corners.every(([cx, cz]) => Math.abs(this.natural(cx, cz)) < 0.02)) {
				return null;
			}
		}

		const places = Array.from({length: Squares * Squares}, (_, i) =>
			this.measure(x + i % Squares * CellSize / Squares, z + Math.floor(i / Squares) * CellSize / Squares));

		return places.some(place => Math.abs(this.getGround(place, 0) - place.natural) > 0.005) ? places : null;
	}

	/** Is any of the land in this cell changed */
	public hasCell(cellX: number, cellZ: number): boolean {
		return this.getCell(cellX, cellZ) !== null;
	}

	/**
	 * The corners of a level of `grid` in a cell, x fastest. Squares are too large for a wall, so the ones next to it are
	 * drawn up to it from both sides, those of the land above those of the water
	 */
	public getLevel(cellX: number, cellZ: number, level: number): CoastCorner[] {
		const places = this.getCell(cellX, cellZ);
		const squares = LevelSquares[level];
		const size = CellSize / squares;

		return Array.from({length: squares * squares}, (_, i) => {
			const [u, v] = [i % squares, Math.floor(i / squares)];
			const place = places[(v * Squares + u) * Squares / squares];
			const {distance, isQuay, sea, natural, toEdge} = place;
			const isSea = distance < 0 && sea > 0;
			const coarse = this.getCoarse(cellX * Squares + u * Squares / squares, cellZ * Squares + v * Squares / squares);
			const ground = coarse === null ? this.getGround(place) : natural + coarse;
			const behind = 1 - BehindWall * this.scale / distance;
			const isAtWall = isQuay && sea > 0 && Math.abs(distance) < size * 1.45 &&
				this.isBetween(cellX * CellSize + u * size, cellZ * CellSize + v * size, size, distance < 0);

			return {
				change: ground - natural, isSea, toWall: isAtWall && distance !== 0 ? toEdge.map(v => v * behind) as Point : [0, 0],
				drop: isSea ? this.getGround(place, 0) - ground : 0
			};
		});
	}

	/**
	 * Away from the water the slope behind a quay is made of the largest squares only: everything that lies on it is cut
	 * along the squares it is made of, and nobody sees the difference. Null where that is not so
	 */
	private getCoarse(cornerX: number, cornerZ: number): number | null {
		const step = Squares / LevelSquares[LevelSquares.length - 1];
		const [i, j] = [Math.floor(cornerX / step), Math.floor(cornerZ / step)];
		const corners = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([u, v]) => this.getPlace(u * step, v * step));

		if (corners.some(place => place !== null && place.distance < Margin && !(place.isQuay && place.distance > -Margin))) {
			return null;
		}

		return getCornerWeights(i, j, cornerX / step - i, cornerZ / step - j)
			.reduce((sum, weight, k) => sum + (corners[k] === null ? 0 : weight * (this.getGround(corners[k]) - corners[k].natural)), 0);
	}

	/** At a corner of the finest grid. Null where nothing changes */
	private getPlace(cornerX: number, cornerZ: number): Place | null {
		const [cellX, cellZ] = [Math.floor(cornerX / Squares), Math.floor(cornerZ / Squares)];

		return this.getCell(cellX, cellZ)?.[(cornerZ - cellZ * Squares) * Squares + cornerX - cellX * Squares] ?? null;
	}

	/** Is a corner beside this one on the other side of the water's edge */
	private isBetween(x: number, z: number, size: number, isWater: boolean): boolean {
		return [-1, 0, 1].some(i => [-1, 0, 1].some(j => this.isWater(x + i * size, z + j * size) !== isWater));
	}

	/** Is the nearest bank a wall */
	public isAtWall(x: number, z: number): boolean {
		return this.shore.findNearest(x, z).edge?.isQuay ?? false;
	}

	/** Is this place on the water so near to a wall that nobody can wade there */
	public isBelowWall(x: number, z: number): boolean {
		if (!this.wallCells.has(Math.floor(x / SmallCell) * 10000 + Math.floor(z / SmallCell))) {
			return false;
		}

		const {distance, edge} = this.shore.findNearest(x, z);

		return edge !== null && edge.isQuay && distance < WallWater * this.scale && this.isWater(x, z) && this.getSea(x, z) > 0;
	}

	/** The land with its shore, before roads are cut into it */
	public getHeight(x: number, z: number): number {
		const unit = CellSize / Squares;
		const [cornerX, cornerZ] = [Math.round(x / unit), Math.round(z / unit)];
		// Most who ask stand on a corner of the finest grid: that is known already
		const isCorner = Math.abs(cornerX * unit - x) < 1e-6 && Math.abs(cornerZ * unit - z) < 1e-6;
		const [cellX, cellZ] = isCorner ?
			[Math.floor(cornerX / Squares), Math.floor(cornerZ / Squares)] : [Math.floor(x / CellSize), Math.floor(z / CellSize)];

		if (Math.min(cellX, cellZ) < -2 || Math.max(cellX, cellZ) > TileCells + 1) {
			return this.natural(x, z);
		}

		if (!isCorner) {
			return this.hasCell(cellX, cellZ) ? this.getGround(this.measure(x, z)) : this.natural(x, z);
		}

		const place = this.getPlace(cornerX, cornerZ);

		if (place === null) {
			return this.natural(x, z);
		}

		const coarse = this.getCoarse(cornerX, cornerZ);

		return coarse === null ? this.getGround(place) : place.natural + coarse;
	}

	/** 0 to 1: how much of a quay, or of the slope behind it, there is at a place */
	public getQuay(x: number, z: number): number {
		return this.shore.hasNear(x, z) ? this.measure(x, z).quay : 0;
	}
}
