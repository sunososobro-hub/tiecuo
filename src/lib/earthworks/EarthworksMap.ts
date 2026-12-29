import {EarthworksBuffers, IndexSide} from "~/lib/earthworks/Earthworks";
import {WallBuffers, WallUnit} from "~/lib/earthworks/coast";
import {BlockCorners, CellSize, getCornerWeights, LevelSquares, TileCells} from "~/lib/earthworks/grid";

/** Cells from Mercator 0 to the edge of the world */
const HalfWorld = 2 ** 19;

/** Between the edge of the ground and the face of a wall, Mercator meters. A bit more than `BehindWall` in `coast` */
const WallThickness = 0.4;

interface Block {
	data: Float32Array;
	/** Where it starts in `data` */
	at: number;
}

interface Cell {
	pieces: Block[];
	/** Of the walls in it, see `WallBuffers` */
	wall?: {data: Int16Array; at: number};
	/** All of them as one; made when somebody asks for it */
	whole: Block | null;
}

/**
 * What was built into the land of all loaded tiles. Cells and corners are counted from Mercator 0, meters are
 * Mercator meters. A bank that reaches into the next tile is known to both, the one that is more sure of itself counts
 */
export default class EarthworksMap {
	private readonly cells: Map<number, Cell> = new Map();
	/** Told about every tile whose land changes: its south-west corner */
	public onChange: (x: number, z: number) => void = () => null;

	/** @param cellX number of the south-west cell of the tile */
	public add({index, blocks, wallIndex, walls}: EarthworksBuffers & Partial<WallBuffers>, cellX: number, cellZ: number): void {
		this.forBlocks(index, cellX, cellZ, (key, block) => {
			this.setPieces(key, [...this.cells.get(key)?.pieces ?? [], {data: blocks, at: block * BlockCorners * 2}]);
		});

		if (wallIndex) {
			this.forBlocks(wallIndex, cellX, cellZ, (key, block) => {
				this.cells.get(key).wall ??= {data: walls, at: block * BlockCorners * 3};
			});
		}

		this.onChange(cellX * CellSize, cellZ * CellSize);
	}

	public remove({index, blocks, walls}: EarthworksBuffers & Partial<WallBuffers>, cellX: number, cellZ: number): void {
		this.forBlocks(index, cellX, cellZ, key => {
			const cell = this.cells.get(key);

			if (cell?.wall?.data === walls) {
				cell.wall = undefined;
			}

			this.setPieces(key, cell?.pieces.filter(({data}) => data !== blocks) ?? []);
		});
		this.onChange(cellX * CellSize, cellZ * CellSize);
	}

	private setPieces(key: number, pieces: Block[]): void {
		if (pieces.length > 0) {
			this.cells.set(key, {pieces, whole: pieces.length === 1 ? pieces[0] : null, wall: this.cells.get(key)?.wall});
		} else {
			this.cells.delete(key);
		}
	}

	public get isEmpty(): boolean {
		return this.cells.size === 0;
	}

	/** All levels of a cell: pairs of meters up or down and the share of made ground, see `grid`. Null for untouched land */
	public getBlock(cellX: number, cellZ: number): Block | null {
		const cell = this.cells.get(getKey(cellX, cellZ));

		if (!cell) {
			return null;
		}

		cell.whole ??= merge(cell.pieces);

		return cell.whole;
	}

	/** Where the ground of a cell is drawn up to a wall, laid out as the blocks but with three numbers for each corner */
	public getWall(cellX: number, cellZ: number): {data: Int16Array; at: number} | undefined {
		return this.cells.get(getKey(cellX, cellZ))?.wall;
	}

	/** Meters up or down at a place, on the finest grid. Out on the water beside a quay down to the water */
	public getChange(x: number, z: number): number {
		const squares = LevelSquares[0];
		const [atX, atZ] = [x / CellSize * squares, z / CellSize * squares];
		const [cornerX, cornerZ] = [Math.floor(atX), Math.floor(atZ)];

		// The corners of the last squares of a cell are in the next one, and that is untouched only if they are
		if (this.getBlock(Math.floor(x / CellSize), Math.floor(z / CellSize)) === null) {
			return 0;
		}

		return getCornerWeights(cornerX, cornerZ, atX - cornerX, atZ - cornerZ)
			.reduce((sum, weight, i) => sum + weight * this.readCorner(cornerX + (i & 1), cornerZ + (i >> 1)), this.getDrop(atX, atZ));
	}

	/** x, z to the wall, and down, see `CoastCorner` */
	private readWall(cornerX: number, cornerZ: number): [toX: number, toZ: number, drop: number] {
		const squares = LevelSquares[0];
		const [cellX, cellZ] = [Math.floor(cornerX / squares), Math.floor(cornerZ / squares)];
		const wall = this.getWall(cellX, cellZ);
		const at = wall && wall.at + ((cornerZ - cellZ * squares) * squares + cornerX - cellX * squares) * 3;

		return wall ? [wall.data[at] / WallUnit, wall.data[at + 1] / WallUnit, wall.data[at + 2] / WallUnit] : [0, 0, 0];
	}

	/** How far the ground is below the height of the quay out on the water. In squares of the finest grid */
	private getDrop(atX: number, atZ: number): number {
		const [cornerX, cornerZ] = [Math.floor(atX), Math.floor(atZ)];
		const corners = [0, 1, 2, 3].map(i => this.readWall(cornerX + (i & 1), cornerZ + (i >> 1)));
		const lowest = Math.min(...corners.map(([, , drop]) => drop));

		if (lowest === 0) {
			return 0;
		}

		const [u, v] = [atX - cornerX, atZ - cornerZ];
		const nearest = Math.round(u) + Math.round(v) * 2;
		const [toX, toZ, drop] = corners[nearest];
		const length = Math.hypot(toX, toZ);

		if (length > 0) {
			// How far past the wall, seen from the corner. The ground ends a little behind it: up to there one stands on the quay
			const unit = CellSize / LevelSquares[0];
			const past = (((u - Math.round(u)) * unit - toX) * toX + ((v - Math.round(v)) * unit - toZ) * toZ) / length;

			if (drop < 0 ? past >= -WallThickness : past < WallThickness) {
				return 0;
			}
		} else if (drop === 0 && corners.some(([x, z]) => x !== 0 || z !== 0)) {
			return 0;
		}

		// On the water, where the corners of the land count as low as the others
		return getCornerWeights(cornerX, cornerZ, u, v).reduce((sum, weight, i) =>
			sum + weight * (corners[i][2] || (corners[i][0] !== 0 || corners[i][1] !== 0 ? lowest : 0)), 0);
	}

	private readCorner(cornerX: number, cornerZ: number): number {
		const squares = LevelSquares[0];
		const [cellX, cellZ] = [Math.floor(cornerX / squares), Math.floor(cornerZ / squares)];
		const block = this.getBlock(cellX, cellZ);

		return block === null ? 0 :
			block.data[block.at + ((cornerZ - cellZ * squares) * squares + cornerX - cellX * squares) * 2];
	}

	private forBlocks(index: Int16Array, cellX: number, cellZ: number, callback: (key: number, block: number) => void): void {
		index.forEach((block, i) => {
			if (block !== -1) {
				callback(getKey(cellX + i % IndexSide - 1, cellZ + Math.floor(i / IndexSide) - 1), block);
			}
		});
	}
}

function merge(pieces: Block[]): Block {
	const data = new Float32Array(BlockCorners * 2);

	for (let i = 0; i < data.length; i += 2) {
		let total = 0;

		for (const piece of pieces) {
			const share = piece.data[piece.at + i + 1];
			const weight = share ** 8;

			total += weight;
			data[i] += weight * piece.data[piece.at + i];
			data[i + 1] += weight * share;
		}

		if (total > 0) {
			data[i] /= total;
			data[i + 1] /= total;
		}
	}

	return {data, at: 0};
}

const getKey = (cellX: number, cellZ: number): number => (cellX + HalfWorld) * HalfWorld * 2 + cellZ + HalfWorld;

/** Number of the south-west cell of a tile of zoom 16 */
export function getFirstCell(tileX: number, tileY: number): [x: number, z: number] {
	return [HalfWorld - (tileY + 1) * TileCells, tileX * TileCells - HalfWorld];
}
