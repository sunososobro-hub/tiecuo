import {
	BlockCorners, CellSize, getCornerWeights, LevelCount, LevelOffsets, LevelSquares, TileCells
} from "~/lib/earthworks/grid";
import type {GetBump} from "~/lib/earthworks/bumps";
import type Coast from "~/lib/earthworks/coast";
import {CoastShare, WallBuffers, WallUnit} from "~/lib/earthworks/coast";

/**
 * A line that something runs along at a height of its own: the land is brought to that height as far as the thing is
 * wide, and then meets the hill again. Mercator meters in a tile, heights too
 */
export interface Strip {
	points: {
		x: number;
		z: number;
		/** Height of the thing here */
		height: number;
		/** 0 leaves the land as it is, 1 gives it the height above */
		share: number;
	}[];
	halfWidth: number;
}

/** What the worker hands to the main thread, for all levels of `grid` */
export interface EarthworksBuffers extends Partial<WallBuffers> {
	/** For each cell from one before the tile to one behind it: which block it is, or -1. x runs fastest */
	index: Int16Array;
	/** Meters up or down, and how much of the land is made ground (0..1): BlockCorners pairs for each block */
	blocks: Float32Array;
}

/** Cells along one side with the ones around the tile, which take the banks that reach out of it */
export const IndexSide = TileCells + 2;
/** The bank ends this far from the edge of the thing. Meters */
export const Reach = 13.5;
/** Up to here from its edge the land is level with it: every triangle that touches it has to be. One for each level */
const Margins = LevelSquares.map(squares => Math.min(CellSize / squares * 1.45, Reach - 3.5));

/** What nobody sees on the grid of a level: the coarser ones are drawn farther away. Meters */
const Unevenness = [0.01, 0.04, 0.1];

/** Finer land that differs less from the grid of cells is left out. Mercator meters */
const LeastDetail = 0.02;

/** Plants are gone where so much of the ground is made: nothing of them is drawn there */
const BareShare = 0.65;

/** What a square of the ground is like */
export enum Lie {
	Known = 1,
	/** As good as two flat triangles, whichever grid it is drawn on */
	Plain = 2,
	/** All of it is made ground: nothing grows here */
	Bare = 4,
	/** The plants end somewhere in it */
	HasEdge = 8
}

/** Squares of 16, 8, 4, 2 and 1 in a cell */
const SquaresInCell = 341;

const getIndex = (cellX: number, cellZ: number): number => (cellZ + 1) * IndexSide + cellX + 1;

/** How the land of a tile is changed by what is built into it: roads (`roadStrips`), later the bed of a stream */
export default class Earthworks {
	private readonly index: Int16Array = new Int16Array(IndexSide ** 2).fill(-1);
	private blocks: Float32Array = new Float32Array(0);
	private blockCount: number = 0;
	/** `Lie` of every square that was asked for: a town has many things lying on the same ones */
	private lies: Uint8Array = null;

	private readonly wallIndex: Int16Array = null;
	private walls: Int16Array = null;

	/**
	 * @param getNatural height of the untouched land
	 * @param getBump makes the banks uneven, see `bumps`
	 * @param coast where the tile has a shore, what that makes of the land. The strips go by it
	 * @param getDetail how much higher the untouched land is than on the grid of cells, where it is known finer than that
	 */
	public constructor(
		strips: Strip[], getNatural: (x: number, z: number) => number, getBump: GetBump = null, private readonly coast: Coast = null,
		getDetail: (x: number, z: number) => number = null
	) {
		this.markCells(strips);

		if (getDetail) {
			this.markDetail(getDetail);
		}

		if (coast) {
			this.markCoast(coast);
			getNatural = (x, z): number => coast.getHeight(x, z);
		}

		if (this.blockCount > 0) {
			this.blocks = new Float32Array(this.blockCount * BlockCorners * 2);

			for (let level = 0; level < LevelCount; level++) {
				this.fillLevel(level, strips, getNatural, getBump);
			}

			if (coast) {
				this.wallIndex = new Int16Array(IndexSide ** 2).fill(-1);
				this.addCoast(coast);
			}

			if (getDetail) {
				this.addDetail(getDetail);
			}
		}
	}

	private markDetail(getDetail: (x: number, z: number) => number): void {
		const squares = LevelSquares[LevelCount - 1];

		this.forAllCells((cellX, cellZ) => {
			const at = getIndex(cellX, cellZ);

			for (let i = 0; this.index[at] === -1 && i < (squares + 1) ** 2; i++) {
				const [x, z] = [cellX + i % (squares + 1) / squares, cellZ + Math.floor(i / (squares + 1)) / squares];

				if (Math.abs(getDetail(x * CellSize, z * CellSize)) > LeastDetail) {
					this.index[at] = this.blockCount++;
				}
			}
		});
	}

	/** On top of all else: that was worked out on the finer land already */
	private addDetail(getDetail: (x: number, z: number) => number): void {
		this.forAllCells((cellX, cellZ) => {
			const block = this.getBlock(cellX, cellZ);

			for (let level = 0; block !== -1 && level < LevelCount; level++) {
				const squares = LevelSquares[level];

				for (let i = 0; i < squares * squares; i++) {
					const out = (block * BlockCorners + LevelOffsets[level] + i) * 2;

					this.blocks[out] += getDetail((cellX + i % squares / squares) * CellSize, (cellZ + Math.floor(i / squares) / squares) * CellSize);
					// the tile next to this one knows the same, and plants stay
					this.blocks[out + 1] = Math.max(CoastShare, this.blocks[out + 1]);
				}
			}
		});
	}

	private forAllCells(callback: (cellX: number, cellZ: number) => void): void {
		for (let cellZ = -1; cellZ <= TileCells; cellZ++) {
			for (let cellX = -1; cellX <= TileCells; cellX++) {
				callback(cellX, cellZ);
			}
		}
	}

	public get isEmpty(): boolean {
		return this.blockCount === 0;
	}

	/** Call it last: beyond its edge a tile does not know every shore, so there the next tile has the say (`EarthworksMap`) */
	public getBuffers(): EarthworksBuffers {
		this.index.forEach((block, i) => {
			const [cellX, cellZ] = [i % IndexSide - 1, Math.floor(i / IndexSide) - 1];

			if (block !== -1 && (Math.min(cellX, cellZ) < 0 || Math.max(cellX, cellZ) >= TileCells)) {
				for (let k = 0; k < BlockCorners; k++) {
					this.blocks[(block * BlockCorners + k) * 2 + 1] /= 2;
				}
			}
		});

		return {index: this.index, blocks: this.blocks, ...(this.walls && {wallIndex: this.wallIndex, walls: this.walls})};
	}

	/** Is any of the land in this cell changed */
	public hasCell(cellX: number, cellZ: number): boolean {
		return this.getBlock(cellX, cellZ) !== -1;
	}

	/** `Lie` of a square of a changed cell: its first corner on the finest grid, and how many squares of that along a side */
	public getLie(cornerX: number, cornerZ: number, size: number): number {
		const squares = LevelSquares[0];
		const [cellX, cellZ] = [Math.floor(cornerX / squares), Math.floor(cornerZ / squares)];
		const inRow = squares / size;
		const at = this.getBlock(cellX, cellZ) * SquaresInCell + (inRow * inRow - 1) / 3 +
			(cornerZ - cellZ * squares) / size * inRow + (cornerX - cellX * squares) / size;

		this.lies ??= new Uint8Array(this.blockCount * SquaresInCell);
		this.lies[at] ||= this.findLie(cornerX, cornerZ, size);

		return this.lies[at];
	}

	private findLie(cornerX: number, cornerZ: number, size: number): number {
		let [least, most] = [1, 0];

		for (let z = 0; z <= size; z++) {
			for (let x = 0; x <= size; x++) {
				const share = this.read(cornerX + x, cornerZ + z, 1);

				least = Math.min(least, share);
				most = Math.max(most, share);
			}
		}

		const isPlain = most === 0 || LevelSquares.every((squares, level) => {
			const step = LevelSquares[0] / squares;

			return step >= size || this.isPlainOn(level, cornerX / step, cornerZ / step, size / step);
		});

		return Lie.Known | (isPlain ? Lie.Plain : 0) | (least > BareShare ? Lie.Bare : 0) | (most - least > 0.2 ? Lie.HasEdge : 0);
	}

	private isPlainOn(level: number, cornerX: number, cornerZ: number, size: number): boolean {
		const at = (x: number, z: number): number => this.read(cornerX + x, cornerZ + z, 0, level);
		const corners = [at(0, 0), at(size, 0), at(0, size), at(size, size)];
		const [squareX, squareZ] = [cornerX / size, cornerZ / size];

		for (let z = 0; z <= size; z++) {
			for (let x = 0; x <= size; x++) {
				const weights = getCornerWeights(squareX, squareZ, x / size, z / size);
				const plain = weights.reduce((sum, weight, i) => sum + weight * corners[i], 0);

				if (Math.abs(at(x, z) - plain) > Unevenness[level]) {
					return false;
				}
			}
		}

		return true;
	}

	/** Does all the water here belong to the sea, which has a height of its own */
	public isSea(x: number, z: number): boolean {
		return this.coast !== null && this.coast.getSea(x, z) === 1;
	}

	/** What to add to the height of the untouched land */
	public getChange(x: number, z: number): number {
		return this.interpolate(x, z, 0);
	}

	public getShareAt(x: number, z: number): number {
		return this.interpolate(x, z, 1);
	}

	private interpolate(x: number, z: number, part: 0 | 1): number {
		if (this.isEmpty) {
			return 0;
		}

		const squares = LevelSquares[0];
		const [atX, atZ] = [x / CellSize * squares, z / CellSize * squares];
		const [cornerX, cornerZ] = [Math.floor(atX), Math.floor(atZ)];
		const weights = getCornerWeights(cornerX, cornerZ, atX - cornerX, atZ - cornerZ);

		return weights[0] * this.read(cornerX, cornerZ, part) + weights[1] * this.read(cornerX + 1, cornerZ, part) +
			weights[2] * this.read(cornerX, cornerZ + 1, part) + weights[3] * this.read(cornerX + 1, cornerZ + 1, part);
	}

	private read(cornerX: number, cornerZ: number, part: 0 | 1, level: number = 0): number {
		const squares = LevelSquares[level];
		const [cellX, cellZ] = [Math.floor(cornerX / squares), Math.floor(cornerZ / squares)];
		const block = this.getBlock(cellX, cellZ);

		return block === -1 ? 0 :
			this.blocks[(
				block * BlockCorners + LevelOffsets[level] + (cornerZ - cellZ * squares) * squares + cornerX - cellX * squares
			) * 2 + part];
	}

	private getBlock(cellX: number, cellZ: number): number {
		return cellX < -1 || cellZ < -1 || cellX > TileCells || cellZ > TileCells ? -1 : this.index[getIndex(cellX, cellZ)];
	}

	private markCells(strips: Strip[]): void {
		for (const {points, halfWidth} of strips) {
			for (let i = 1; i < points.length; i++) {
				if (points[i - 1].share > 0 || points[i].share > 0) {
					this.forCells(points[i - 1], points[i], halfWidth + Reach, at => {
						if (this.index[at] === -1) {
							this.index[at] = this.blockCount++;
						}
					});
				}
			}
		}
	}

	private markCoast(coast: Coast): void {
		for (let cellZ = -1; cellZ <= TileCells; cellZ++) {
			for (let cellX = -1; cellX <= TileCells; cellX++) {
				const at = getIndex(cellX, cellZ);

				if (this.index[at] === -1 && coast.hasCell(cellX, cellZ)) {
					this.index[at] = this.blockCount++;
				}
			}
		}
	}

	/** The strips are laid on the shore. The sea is where the map has it, whatever is built beside it */
	private addCoast(coast: Coast): void {
		const walls: number[][] = [];

		for (let cellZ = -1; cellZ <= TileCells; cellZ++) {
			for (let cellX = -1; cellX <= TileCells; cellX++) {
				const block = this.getBlock(cellX, cellZ);

				if (block === -1 || !coast.hasCell(cellX, cellZ)) {
					continue;
				}

				const wall: number[] = [];

				for (let level = 0; level < LevelCount; level++) {
					coast.getLevel(cellX, cellZ, level).forEach(({change, isSea, toWall, drop}, i) => {
						const out = (block * BlockCorners + LevelOffsets[level] + i) * 2;

						this.blocks[out] = isSea ? change : this.blocks[out] + change;
						this.blocks[out + 1] = isSea ? CoastShare : Math.max(CoastShare, this.blocks[out + 1]);
						wall.push(...[...toWall, drop].map(v => Math.round(v * WallUnit)));
					});
				}

				if (wall.some(v => v !== 0)) {
					this.wallIndex[getIndex(cellX, cellZ)] = walls.length;
					walls.push(wall);
				}
			}
		}

		if (walls.length > 0) {
			this.walls = Int16Array.from(walls.flat());
		}
	}

	private forCells(a: {x: number; z: number}, b: {x: number; z: number}, reach: number, callback: (at: number) => void): void {
		const clamp = (v: number): number => Math.max(-1, Math.min(TileCells, Math.floor(v / CellSize)));

		if (
			Math.max(a.x, b.x) + reach < -CellSize || Math.max(a.z, b.z) + reach < -CellSize ||
			Math.min(a.x, b.x) - reach > (TileCells + 1) * CellSize || Math.min(a.z, b.z) - reach > (TileCells + 1) * CellSize
		) {
			return;
		}

		for (let z = clamp(Math.min(a.z, b.z) - reach); z <= clamp(Math.max(a.z, b.z) + reach); z++) {
			for (let x = clamp(Math.min(a.x, b.x) - reach); x <= clamp(Math.max(a.x, b.x) + reach); x++) {
				callback(getIndex(x, z));
			}
		}
	}

	private fillLevel(level: number, strips: Strip[], getNatural: (x: number, z: number) => number, getBump: GetBump): void {
		const squares = LevelSquares[level];
		const size = CellSize / squares;
		const margin = Margins[level];
		const side = IndexSide * squares;
		const [first, last] = [-squares, side - squares - 1];
		// Weights of all strips here, their heights and shares, and the distance to the nearest edge
		const sums = new Float64Array(side * side * 3);
		const edges = new Float32Array(side * side).fill(Reach);

		for (const {points, halfWidth} of strips) {
			const reach = halfWidth + Reach;

			for (let i = 1; i < points.length; i++) {
				const [a, b] = [points[i - 1], points[i]];
				let isNeeded = false;

				this.forCells(a, b, reach, at => {
					isNeeded = isNeeded || this.index[at] !== -1;
				});

				if (!isNeeded) {
					continue;
				}

				const [dx, dz] = [b.x - a.x, b.z - a.z];
				const lengthSq = dx * dx + dz * dz || 1;
				const fromX = Math.max(first, Math.ceil((Math.min(a.x, b.x) - reach) / size));
				const toX = Math.min(last, Math.floor((Math.max(a.x, b.x) + reach) / size));
				const fromZ = Math.max(first, Math.ceil((Math.min(a.z, b.z) - reach) / size));
				const toZ = Math.min(last, Math.floor((Math.max(a.z, b.z) + reach) / size));

				for (let cornerZ = fromZ; cornerZ <= toZ; cornerZ++) {
					const z = cornerZ * size;

					for (let cornerX = fromX; cornerX <= toX; cornerX++) {
						const x = cornerX * size;
						const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq));
						const awayX = a.x + dx * t - x;
						const awayZ = a.z + dz * t - z;
						const edge = Math.sqrt(awayX * awayX + awayZ * awayZ) - halfWidth;

						if (edge >= Reach) {
							continue;
						}

						const at = (cornerZ - first) * side + cornerX - first;
						const share = a.share + (b.share - a.share) * t;
						// The nearest thing decides about the level ground around it; between two of them the land goes
						// from one to the other, as between the legs of a hairpin
						const away = 1 + 2 * (edge - margin);
						const weight = edge < margin ? Math.exp(3 * (margin - edge)) : 1 / (away * away);

						sums[at * 3] += weight;
						sums[at * 3 + 1] += weight * share * (a.height + (b.height - a.height) * t);
						sums[at * 3 + 2] += weight * share;
						edges[at] = Math.min(edges[at], edge);
					}
				}
			}
		}

		for (let cellZ = -1; cellZ <= TileCells; cellZ++) {
			for (let cellX = -1; cellX <= TileCells; cellX++) {
				const block = this.index[getIndex(cellX, cellZ)];

				if (block === -1) {
					continue;
				}

				for (let i = 0; i < squares * squares; i++) {
					const [cornerX, cornerZ] = [cellX * squares + i % squares, cellZ * squares + Math.floor(i / squares)];
					const at = (cornerZ - first) * side + cornerX - first;
					const weight = sums[at * 3];

					if (weight === 0) {
						continue;
					}

					const bank = Math.min(1, (Reach - edges[at]) / (Reach - margin));
					const [height, share] = [sums[at * 3 + 1] / weight, sums[at * 3 + 2] / weight];
					const out = (block * BlockCorners + LevelOffsets[level] + i) * 2;
					const [x, z] = [cornerX * size, cornerZ * size];
					// As much of them as the road leans: beside a level one the land is not touched
					const bump = getBump && share > 0 ? share * getBump(x, z, edges[at], margin, Reach, size) : 0;

					this.blocks[out] = bank * (height - share * getNatural(x, z)) + bump;
					this.blocks[out + 1] = bank * share;
				}
			}
		}
	}
}
