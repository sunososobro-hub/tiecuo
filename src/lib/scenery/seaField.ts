// How far from the land every place of the sea around the camera is, for the waves (#1293): worked out of the tiles that are
// loaded, on a square the shaders read as a picture. Map units (Mercator meters), x to the north and z to the east

import {SeaCells} from "~/lib/scenery/sea";

/** Cells along one side of the square */
export const FieldSide = 256;
/** Map units of one step of a byte of the picture. It has to reach farther than the waves far out keep from the land (`seaDepth.ts`) */
export const FieldStep = 1;
/** Places asked in a cell, each way */
const Asked = 2;
const RowsAtOnce = 32;

export interface SeaTile {
	position: {x: number; z: number};
	/** Of `getSeaCells` */
	sea: Uint8Array | null;
	/** Whether water is seen at a place of the tile */
	isWet(x: number, z: number): boolean;
}

/** Of a cell in which so many of the asked places are sea: from its middle to the land, below 0 on land */
const getStart = (wet: number, cell: number): number => wet === Asked ** 2 ? Infinity : (wet / Asked ** 2 - 0.5) * cell;

export interface SeaField {
	/** Of the first cell, which goes on for `cell` */
	x: number;
	z: number;
	cell: number;
	/** x first, in steps of `FieldStep`. 0: land, or not known */
	data: Uint8Array;
	hasSea: boolean;
}

/**
 * A step of the work for each `yield`.
 * @param isOpenSea whether a place that no tile of the list has is sea all the same. Asked for the middle of a tile
 */
export function* workSeaField(
	center: {x: number; z: number}, tiles: SeaTile[], tileSize: number, isOpenSea: (x: number, z: number) => boolean
): Generator<void, SeaField> {
	const cell = tileSize / SeaCells;
	const [firstX, firstZ] = [center.x, center.z].map(value => Math.round(value / cell) - FieldSide / 2);
	const distance = new Float32Array(FieldSide ** 2).fill(-cell / 2);
	const known: Map<string, SeaTile> = new Map();
	const getKey = (x: number, z: number): string => `${Math.round(x / tileSize)},${Math.round(z / tileSize)}`;
	let hasSea = false;

	for (const tile of tiles) {
		known.set(getKey(tile.position.x, tile.position.z), tile);
	}

	const fromX = Math.floor(firstX / SeaCells);
	const fromZ = Math.floor(firstZ / SeaCells);

	for (let tileX = fromX; tileX * SeaCells < firstX + FieldSide; tileX++) {
		for (let tileZ = fromZ; tileZ * SeaCells < firstZ + FieldSide; tileZ++) {
			const tile = known.get(`${tileX},${tileZ}`);

			if (tile ? !tile.sea : !isOpenSea((tileX + 0.5) * tileSize, (tileZ + 0.5) * tileSize)) {
				continue;
			}

			for (let i = Math.max(0, firstX - tileX * SeaCells); i < SeaCells && tileX * SeaCells + i < firstX + FieldSide; i++) {
				for (let j = Math.max(0, firstZ - tileZ * SeaCells); j < SeaCells && tileZ * SeaCells + j < firstZ + FieldSide; j++) {
					const bit = i * SeaCells + j;
					let wet = Asked ** 2;

					if (tile) {
						wet = 0;

						for (let k = 0; k < Asked ** 2 && (tile.sea[bit >> 3] & 1 << (bit & 7)) !== 0; k++) {
							wet += +tile.isWet((i + (k % Asked + 0.5) / Asked) * cell, (j + (Math.floor(k / Asked) + 0.5) / Asked) * cell);
						}
					}

					hasSea ||= wet > 0;
					distance[(tileX * SeaCells + i - firstX) * FieldSide + tileZ * SeaCells + j - firstZ] = getStart(wet, cell);
				}
			}

			yield;
		}
	}

	if (hasSea) {
		// there and back, with steps to the eight cells around
		for (const sign of [1, -1]) {
			for (let u = 0; u < FieldSide; u++) {
				for (let v = 0; v < FieldSide; v++) {
					const at = sign > 0 ? u * FieldSide + v : (FieldSide - 1 - u) * FieldSide + FieldSide - 1 - v;
					let least = distance[at];

					if (v > 0) {
						least = Math.min(least, distance[at - sign] + cell);
					}

					if (u > 0) {
						least = Math.min(least, distance[at - sign * FieldSide] + cell);

						if (v > 0) {
							least = Math.min(least, distance[at - sign * (FieldSide + 1)] + cell * Math.SQRT2);
						}

						if (v < FieldSide - 1) {
							least = Math.min(least, distance[at - sign * (FieldSide - 1)] + cell * Math.SQRT2);
						}
					}

					distance[at] = least;
				}

				if (u % RowsAtOnce === RowsAtOnce - 1) {
					yield;
				}
			}
		}
	}

	return {
		x: firstX * cell, z: firstZ * cell, cell, hasSea,
		data: Uint8Array.from(distance, value => Math.max(0, Math.min(255, Math.round(value / FieldStep))))
	};
}

/** Map units to the land, between the middles of the cells as the graphics card reads it. 0 beyond the square */
export function readSeaField({x: x0, z: z0, cell, data}: SeaField, x: number, z: number): number {
	const [u, v] = [(x - x0) / cell - 0.5, (z - z0) / cell - 0.5];

	if (!(u >= 0 && v >= 0 && u < FieldSide - 1 && v < FieldSide - 1)) {
		return 0;
	}

	const [i, j] = [Math.floor(u), Math.floor(v)];
	const row = (a: number): number => data[a * FieldSide + j] * (j + 1 - v) + data[a * FieldSide + j + 1] * (v - j);

	return (row(i) * (i + 1 - u) + row(i + 1) * (u - i)) * FieldStep;
}
