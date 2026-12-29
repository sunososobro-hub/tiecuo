import Tile3DProjectedGeometry, {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

/**
 * Where water is seen on a tile (#699): sea, lakes, rivers and streams, less what the map lays over them (bridges, piers,
 * embankments with a road on them). One bit per cell, for everything that moves on the ground: see `lib/game/water.ts`
 */

const TileSize = 611.4962158203125;
/** Cells per side, a bit more than a metre each: a footbridge is wider */
export const WaterCells = 512;
const Cell = TileSize / WaterCells;

/** Calls back for every cell whose middle lies in the triangle, with the weights of its corners b and c */
function fillTriangle(p: Float32Array, at: number, paint: (cell: number, b: number, c: number) => void): void {
	// No lists: the banks of one tile are tens of thousands of triangles
	const ax = p[at] / Cell - 0.5, az = p[at + 2] / Cell - 0.5, bx = p[at + 3] / Cell - 0.5;
	const bz = p[at + 5] / Cell - 0.5, cx = p[at + 6] / Cell - 0.5, cz = p[at + 8] / Cell - 0.5;
	const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);

	if (area === 0) {
		return;
	}

	const lastX = Math.min(WaterCells - 1, Math.floor(Math.max(ax, bx, cx)));
	const lastZ = Math.min(WaterCells - 1, Math.floor(Math.max(az, bz, cz)));

	for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= lastX; x++) {
		for (let z = Math.max(0, Math.ceil(Math.min(az, bz, cz))); z <= lastZ; z++) {
			const b = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / area;
			const c = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / area;

			if (b >= 0 && c >= 0 && b + c <= 1) {
				paint(x * WaterCells + z, b, c);
			}
		}
	}
}

/**
 * @param projected all that lies on the ground of the tile
 * @param isBelowWall where the water is deep right from its edge, at a quay (#780). Comes as a second map behind the first
 * @returns null where there is no water
 */
export default function getWaterMap(
	projected: Pick<Tile3DProjectedGeometry, 'zIndex' | 'positionBuffer' | 'normalBuffer' | 'uvBuffer' | 'textureIdBuffer'>[],
	isBelowWall: (x: number, z: number) => boolean = null
): Uint8Array | null {
	const isWater = (id: number): boolean => id === ProjectedTextures.Water || id === ProjectedTextures.Shore;

	if (!projected.some(({textureIdBuffer}) => isWater(textureIdBuffer[0]))) {
		return null;
	}

	const wet = new Uint8Array(WaterCells * WaterCells);
	// In the order they are drawn
	const layers = [...projected].sort((a, b) => a.zIndex - b.zIndex);

	for (const {zIndex, positionBuffer, normalBuffer: n, uvBuffer: uv, textureIdBuffer} of layers) {
		for (let i = 0; i < textureIdBuffer.length; i += 3) {
			const id = textureIdBuffer[i];

			// U: metres to the bank, below 0 on land. The x of the normal: how much of a road's bank reaches in (ShoreHandler)
			const isBank = id === ProjectedTextures.Shore && zIndex !== ZIndexMap.Waterway;
			const u0 = uv[i * 2], u1 = uv[i * 2 + 2], u2 = uv[i * 2 + 4];

			if (isBank && u0 <= 0 && u1 <= 0 && u2 <= 0) {
				continue;
			}

			if (isBank && (Math.min(u0, u1, u2) <= 0 || Math.max(n[i * 3], n[i * 3 + 3], n[i * 3 + 6]) >= 0.5)) {
				fillTriangle(positionBuffer, i * 3, (cell, b, c) => {
					const mix = (list: Float32Array, size: number): number =>
						list[i * size] * (1 - b - c) + list[(i + 1) * size] * b + list[(i + 2) * size] * c;

					wet[cell] = mix(uv, 2) > 0 && mix(n, 3) < 0.5 ? 1 : wet[cell];
				});
			} else {
				const value = isWater(id) ? 1 : 0;

				fillTriangle(positionBuffer, i * 3, cell => wet[cell] = value);
			}
		}
	}

	const bits = new Uint8Array(wet.length / 8 * (isBelowWall ? 2 : 1));
	let isDry = true;

	for (let i = 0; i < wet.length; i++) {
		if (wet[i]) {
			bits[i >> 3] |= 1 << (i & 7);
			isDry = false;

			if (isBelowWall?.((Math.floor(i / WaterCells) + 0.5) * Cell, (i % WaterCells + 0.5) * Cell)) {
				bits[(wet.length + i) >> 3] |= 1 << (i & 7);
			}
		}
	}

	return isDry ? null : bits;
}

/** Whether water is seen at a place of the tile, in its coordinates (x north, z east) */
export const readWaterMap = (map: Uint8Array, x: number, z: number): boolean => readMap(map, 0, x, z);

/** Whether that water lies below a wall, so that nobody can wade there */
export const readWallWater = (map: Uint8Array, x: number, z: number): boolean => readMap(map, WaterCells * WaterCells, x, z);

function readMap(map: Uint8Array, start: number, x: number, z: number): boolean {
	const cell = start + Math.min(WaterCells - 1, Math.max(0, Math.floor(x / Cell))) * WaterCells +
		Math.min(WaterCells - 1, Math.max(0, Math.floor(z / Cell)));

	return (map[cell >> 3] & 1 << (cell & 7)) !== 0;
}
