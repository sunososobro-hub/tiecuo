import {getCornerWeights} from "~/lib/earthworks/grid";
import {isOnIslandTile, toMap} from "~/lib/scenery/island";

// The heights in the file of tools/map/island/export.mjs. Meters, the sea at 0

const Size = 512;
const Offset = 100;
const Steps = 50;
/** One pixel is a corner of the squares of 9.6 m, `LevelSquares[2]` of lib/earthworks/grid: four in a cell of 38 m */
export const FineZoom = 13;
export const FineSquare = 40075016.68 / 2 ** FineZoom / Size;
const HalfWorld = 2 ** FineZoom * Size / 2;

export type GetTile = (zoom: number, x: number, y: number) => Promise<ArrayBuffer | null>;

/** The values as they are in the file: 0 where it has nothing */
export function unpack(tile: ArrayBuffer): Uint16Array {
	const values = new Uint16Array(tile.slice(0));

	for (let i = 0; i < values.length; i++) {
		if (i % Size !== 0) {
			values[i] += values[i - 1];
		}
	}

	return values;
}

/** Puts the island into a tile of the heights the ground is made of (zoom 12 and 9), and leaves the rest of it */
export function overlay(heights: Float32Array, values: Uint16Array): Float32Array {
	return heights.map((height, i) => values[i] === 0 ? height : values[i] / Steps - Offset);
}

/** The land four times as fine as the ground elsewhere */
export default class IslandHeights {
	private readonly tiles: Map<number, Uint16Array> = new Map();

	public static async load(getTile: GetTile): Promise<IslandHeights> {
		const heights = new IslandHeights();
		const middle = toMap(0, -900);
		const [column, row] = [middle.z / FineSquare + HalfWorld >> 9, HalfWorld - middle.x / FineSquare >> 9];
		const around = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => [column + dx, row + dy]))
			.filter(([x, y]) => isOnIslandTile(x, y, FineZoom));

		await Promise.all(around.map(async ([x, y]) => {
			const tile = await getTile(FineZoom, x, y);

			if (tile) {
				heights.tiles.set(getKey(x, y), unpack(tile));
			}
		}));

		return heights;
	}

	/** NaN off the island and the sea around it */
	private getCorner(cornerX: number, cornerZ: number): number {
		const [column, row] = [cornerZ + HalfWorld, HalfWorld - cornerX - 1];
		const value = this.tiles.get(getKey(column >> 9, row >> 9))?.[(row & 511) * Size + (column & 511)];

		return value ? value / Steps - Offset : NaN;
	}

	/** The sea floor too, below 0. Null where there is nothing. Mercator meters in, meters out */
	public getFloor(x: number, z: number): number | null {
		return this.interpolate(x, z, -Infinity);
	}

	/** Of the ground as it is drawn, which goes on at 0 under the sea */
	public getLand(x: number, z: number): number | null {
		return this.interpolate(x, z, 0);
	}

	private interpolate(x: number, z: number, least: number): number | null {
		const [atX, atZ] = [x / FineSquare, z / FineSquare];
		const [cornerX, cornerZ] = [Math.floor(atX), Math.floor(atZ)];
		const height = getCornerWeights(cornerX, cornerZ, atX - cornerX, atZ - cornerZ).reduce((sum, weight, i) =>
			weight === 0 ? sum : sum + weight * Math.max(least, this.getCorner(cornerX + (i & 1), cornerZ + (i >> 1))), 0);

		return Number.isNaN(height) ? null : height;
	}
}

const getKey = (x: number, y: number): number => y * 2 ** FineZoom + x;
