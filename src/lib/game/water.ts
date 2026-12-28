// The one rule about water for all that moves on the ground (#699): walkers, the dead, passers-by, vehicles.
// Knows nothing of the map: `isWet(x, z)` says where water is seen, and everybody asks through WalkCollision.
// 自己寫 water：partmoor has no such part yet, and this worker could not write there

export type IsWet = (x: number, z: number) => boolean;
export interface Place {
	x: number;
	z: number;
}

/** 估：so far from the bank, metres, one still finds the bottom. Ditches and brooks twice as wide are waded through */
export const WadeReach = 1.5;
/** Along the bank: so many degrees off the way one wants to go are tried, nearest first */
const Turns = [20, 40, 60, 80].flatMap(degrees => [degrees, -degrees]).map(degrees => degrees * Math.PI / 180);
const Around = Array.from({length: 8}, (_, i) => i * Math.PI / 4).map(angle => [Math.cos(angle), Math.sin(angle)]);

/** Too deep to stand in: water all around, as far as one can wade. @param scale map units per metre */
export function isDeepWater(isWet: IsWet, x: number, z: number, scale: number): boolean {
	const reach = WadeReach * scale;

	return isWet(x, z) && Around.every(([dx, dz]) => isWet(x + dx * reach, z + dz * reach));
}

/**
 * A step on foot from one place to another: not into deep water, but along its edge. Whoever is in deep water already
 * (fell in) may go anywhere, or would never get out
 */
export function stepByWater(from: Place, to: Place, isDeep: IsWet): Place {
	if (!isDeep(to.x, to.z) || isDeep(from.x, from.z)) {
		return to;
	}

	const [dx, dz] = [to.x - from.x, to.z - from.z];

	for (const turn of Turns) {
		const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
		const aside = {x: from.x + (dx * cos - dz * sin) * cos, z: from.z + (dx * sin + dz * cos) * cos};

		if (!isDeep(aside.x, aside.z)) {
			return aside;
		}
	}

	return {x: from.x, z: from.z};
}
