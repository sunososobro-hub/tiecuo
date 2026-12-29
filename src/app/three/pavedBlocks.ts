import {groundHash, groundNoise, smooth} from "~/app/three/grassLand";

/** Meters of a concrete paving block: a quarter of the slabs of `groundYard`, so their joints agree */
export const PavedBlock = 0.9;

/**
 * Whether a paving block covers this place, the same rule as `groundSoil` of partmoor with `block` draws, so that no weeds
 * stand in the middle of a block. x, z: the coordinates of the ground noise
 * @param usageAt how built up it is, `dx` and `dz` meters away
 */
export function isUnderBlock(x: number, z: number, usageAt: (dx: number, dz: number) => number): boolean {
	const [cellX, cellZ] = [Math.floor(x / PavedBlock), Math.floor(z / PavedBlock)];
	const [middleX, middleZ] = [(cellX + 0.5) * PavedBlock, (cellZ + 0.5) * PavedBlock];
	const usage = usageAt(middleX - x, middleZ - z);
	const rough = (groundNoise(middleX / 2.9 + 23, middleZ / 2.9 + 23) - 0.5) * 0.3 +
		(groundNoise(middleX / 0.8 + 70, middleZ / 0.8 + 70) - 0.5) * 0.14;
	const score = usage + rough * (1 - smooth(0.85, 1, usage)) - (0.625 + (groundHash(cellX, cellZ) - 0.5) * 0.3);

	if (score <= 0) {
		return false;
	}

	const outer = 1 - smooth(0, 0.2, score);
	const [localX, localZ] = [x - cellX * PavedBlock, z - cellZ * PavedBlock];

	// a broken corner
	const cornerX = Math.floor(groundHash(cellX + 17, cellZ + 17) + 0.5) * PavedBlock;
	const cornerZ = Math.floor(groundHash(cellX + 53, cellZ + 53) + 0.5) * PavedBlock;
	const broken = PavedBlock * groundHash(cellX + 91, cellZ + 91) * 0.75 * outer;

	if (Math.abs(localX - cornerX) + Math.abs(localZ - cornerZ) + (groundNoise(x / 0.09, z / 0.09) - 0.5) * 0.08 < broken) {
		return false;
	}

	// earth that has crept over the rim
	const rim = Math.min(localX, PavedBlock - localX, localZ, PavedBlock - localZ);

	return rim >= Math.max(0, groundNoise(x / 0.21 + 5, z / 0.21 + 5) - 0.3) * 0.45 * outer;
}
