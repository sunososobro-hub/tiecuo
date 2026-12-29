// How loud the river is heard where the player stands (#570). Numbers only; playing it is street/sounds.js

import type {IsWet} from "./water";

/** So near the water, metres, it is as loud as it gets */
export const FullRiver = 3;
/** From so far on nothing is heard */
export const RiverRange = 45;
/** Rings that are looked at, metres. A ditch narrower than the gap between two of them may be missed far off */
const Rings = [3, 6, 10, 15, 22, 30, 40];
const Around = Array.from({length: 16}, (_, i) => i * Math.PI / 8).map(angle => [Math.cos(angle), Math.sin(angle)]);

/**
 * Metres to the nearest water, null when there is none within the outermost ring
 * @param scale map units per metre
 */
export function getNearestWater(isWet: IsWet, x: number, z: number, scale: number): number | null {
	if (isWet(x, z)) {
		return 0;
	}

	const ring = Rings.find(metres => Around.some(([dx, dz]) => isWet(x + dx * metres * scale, z + dz * metres * scale)));

	return ring ?? null;
}

/** 0 to 1 */
export function getRiverVolume(distance: number | null): number {
	if (distance === null || distance >= RiverRange) {
		return 0;
	}

	return Math.min(1, (RiverRange - distance) / (RiverRange - FullRiver)) ** 1.5;
}
