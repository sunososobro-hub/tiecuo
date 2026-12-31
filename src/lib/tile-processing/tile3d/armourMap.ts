import {WaterCells} from "~/lib/tile-processing/tile3d/waterMap";

/**
 * Where tetrapods lie, nobody gets through (#1069): their water is marked as water below a wall in the map of
 * `waterMap.ts`, so the one rule about water (`lib/game/water.ts`) keeps walkers, the dead, passers-by and cars out of
 * it, slides them along it, and lets whoever lands in it walk out. Only water is marked: the top of a breakwater and
 * the land beside it stay as they were, however far a piece reaches over them. Knows nothing of this game
 */

/** One piece: its middle and how far it reaches around it, in the units of the tile */
export interface ArmourFootprint {
	x: number;
	z: number;
	radius: number;
}

const Layer = WaterCells * WaterCells;

const isSet = (map: Uint8Array, cell: number): boolean => (map[cell >> 3] & 1 << (cell & 7)) !== 0;

/**
 * @param map a water map with its second half, of water below walls; changed in place
 * @param tileSize the side of the tile, in its units
 * @returns how many cells were marked that were not before
 */
export default function stampArmour(map: Uint8Array | null, pieces: ArmourFootprint[], tileSize: number): number {
	if (!map || map.length < Layer * 2 / 8 || pieces.length === 0) {
		return 0;
	}

	const cell = tileSize / WaterCells;
	const last = WaterCells - 1;
	let marked = 0;

	for (const {x, z, radius} of pieces) {
		const fromX = Math.max(0, Math.floor((x - radius) / cell)), toX = Math.min(last, Math.floor((x + radius) / cell));
		const fromZ = Math.max(0, Math.floor((z - radius) / cell)), toZ = Math.min(last, Math.floor((z + radius) / cell));

		for (let i = fromX; i <= toX; i++) {
			for (let j = fromZ; j <= toZ; j++) {
				// Any cell the piece reaches into, not only those whose middle it covers: no gaps to slip through
				const dx = Math.max(i * cell - x, 0, x - (i + 1) * cell);
				const dz = Math.max(j * cell - z, 0, z - (j + 1) * cell);
				const at = i * WaterCells + j;

				if (dx * dx + dz * dz > radius * radius || !isSet(map, at) || isSet(map, Layer + at)) {
					continue;
				}

				map[(Layer + at) >> 3] |= 1 << ((Layer + at) & 7);
				marked++;
			}
		}
	}

	return marked;
}
