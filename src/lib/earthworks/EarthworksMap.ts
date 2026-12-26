import {EarthworksBuffers, IndexSide} from "~/lib/earthworks/Earthworks";
import {BlockCorners, CellSize, getCornerWeights, LevelOffsets, LevelSquares, TileCells} from "~/lib/earthworks/grid";

/** Cells from Mercator 0 to the edge of the world */
const HalfWorld = 2 ** 19;

interface Piece {
	data: Float32Array;
	block: number;
}

/**
 * What was built into the land of all loaded tiles. Cells and corners are counted from Mercator 0. A bank that reaches
 * into the next tile is known to both, the one that is more sure of itself counts
 */
export default class EarthworksMap {
	private readonly cells: Map<number, Piece[]> = new Map();
	/** Goes up with every change, to know when to look again */
	public version: number = 0;

	/** @param cellX number of the south-west cell of the tile */
	public add({index, blocks}: EarthworksBuffers, cellX: number, cellZ: number): void {
		this.forBlocks(index, cellX, cellZ, (key, block) => {
			const pieces = this.cells.get(key);

			if (pieces) {
				pieces.push({data: blocks, block});
			} else {
				this.cells.set(key, [{data: blocks, block}]);
			}
		});
		++this.version;
	}

	public remove({index, blocks}: EarthworksBuffers, cellX: number, cellZ: number): void {
		this.forBlocks(index, cellX, cellZ, key => {
			const pieces = this.cells.get(key)?.filter(({data}) => data !== blocks) ?? [];

			if (pieces.length > 0) {
				this.cells.set(key, pieces);
			} else {
				this.cells.delete(key);
			}
		});
		++this.version;
	}

	public get isEmpty(): boolean {
		return this.cells.size === 0;
	}

	/**
	 * Meters up or down at a corner of the grid of a level, and in `out[1]` how much of the ground is made.
	 * Mercator meters: what is stretched with the latitude is these heights too
	 */
	public read(level: number, cornerX: number, cornerZ: number, out: [change: number, share: number]): void {
		const squares = LevelSquares[level];
		const [cellX, cellZ] = [Math.floor(cornerX / squares), Math.floor(cornerZ / squares)];
		const pieces = this.cells.get(getKey(cellX, cellZ));

		out[0] = out[1] = 0;

		if (!pieces) {
			return;
		}

		const corner = LevelOffsets[level] + (cornerZ - cellZ * squares) * squares + cornerX - cellX * squares;

		if (pieces.length === 1) {
			const [{data, block}] = pieces;

			out[0] = data[(block * BlockCorners + corner) * 2];
			out[1] = data[(block * BlockCorners + corner) * 2 + 1];
			return;
		}

		let total = 0;

		for (const {data, block} of pieces) {
			const share = data[(block * BlockCorners + corner) * 2 + 1];
			const weight = share ** 8;

			total += weight;
			out[0] += weight * data[(block * BlockCorners + corner) * 2];
			out[1] += weight * share;
		}

		if (total > 0) {
			out[0] /= total;
			out[1] /= total;
		}
	}

	/** Meters up or down at a place, on the finest grid */
	public getChange(x: number, z: number): number {
		if (this.isEmpty || !this.cells.has(getKey(Math.floor(x / CellSize), Math.floor(z / CellSize)))) {
			return 0;
		}

		const [atX, atZ] = [x / CellSize * LevelSquares[0], z / CellSize * LevelSquares[0]];
		const [cornerX, cornerZ] = [Math.floor(atX), Math.floor(atZ)];
		const weights = getCornerWeights(cornerX, cornerZ, atX - cornerX, atZ - cornerZ);
		const out: [number, number] = [0, 0];

		return weights.reduce((sum, weight, i) => {
			this.read(0, cornerX + (i & 1), cornerZ + (i >> 1), out);

			return sum + weight * out[0];
		}, 0);
	}

	private forBlocks(index: Int16Array, cellX: number, cellZ: number, callback: (key: number, block: number) => void): void {
		index.forEach((block, i) => {
			if (block !== -1) {
				callback(getKey(cellX + i % IndexSide - 1, cellZ + Math.floor(i / IndexSide) - 1), block);
			}
		});
	}
}

const getKey = (cellX: number, cellZ: number): number => (cellX + HalfWorld) * HalfWorld * 2 + cellZ + HalfWorld;

/** Number of the south-west cell of a tile of zoom 16 */
export function getFirstCell(tileX: number, tileY: number): [x: number, z: number] {
	return [HalfWorld - (tileY + 1) * TileCells, tileX * TileCells - HalfWorld];
}
