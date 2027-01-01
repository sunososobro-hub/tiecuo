import {createRandom} from "~/app/three/reef/standIns";

// Where the reef grows (#1032): in clumps, each square of the sea always the same, so that only those near the swimmer
// have to be drawn

export const ReefKinds = ['coral', 'fan', 'tube', 'barrel', 'grass', 'rock'] as const;
export type ReefKind = typeof ReefKinds[number];

/** Meters of one square; it has one clump or none */
export const ReefCell = 6;

export interface Plant {
	kind: ReefKind;
	/** The island's own meters */
	x: number;
	z: number;
	turn: number;
	size: number;
}

/** What a clump is made of: most of it one kind, the rest from around */
const Clumps: ReefKind[][] = [
	['coral', 'coral', 'coral', 'fan', 'rock'],
	['coral', 'tube', 'tube', 'rock', 'rock'],
	['fan', 'fan', 'coral', 'rock', 'grass'],
	['barrel', 'rock', 'tube', 'coral', 'rock'],
	['grass', 'grass', 'grass', 'grass', 'rock']
];

/** The clump of the square (i, j) */
export function growClump(i: number, j: number): Plant[] {
	const random = createRandom(Math.imul(i, 73856093) ^ Math.imul(j, 19349663));

	if (random() < 0.1) {
		return [];
	}

	const clump = Clumps[Math.floor(random() * Clumps.length)];
	const [x, z] = [(i + 0.2 + random() * 0.6) * ReefCell, (j + 0.2 + random() * 0.6) * ReefCell];
	const count = 7 + Math.floor(random() * 10);

	return Array.from({length: count}, () => {
		const [angle, far] = [random() * Math.PI * 2, random() * random() * 3.2];
		const kind = clump[Math.floor(random() * clump.length)];

		return {
			kind, x: x + Math.cos(angle) * far, z: z + Math.sin(angle) * far,
			turn: random() * Math.PI * 2, size: 0.7 + random() * 0.8
		};
	});
}

/** A round place on the bottom, meters */
export interface Spot {
	x: number;
	z: number;
	radius: number;
}

/** Where something of this radius may stand so that it does not grow through any of the `spots`: as near as can be to where it
 * was; null where there is no room */
export function keepClear({x, z, radius}: Spot, spots: Spot[]): {x: number; z: number} | null {
	const isClear = (px: number, pz: number): boolean => spots.every(spot => Math.hypot(px - spot.x, pz - spot.z) > spot.radius + radius - 1e-6);

	for (const spot of spots) {
		const [dx, dz] = [x - spot.x, z - spot.z];
		const far = Math.hypot(dx, dz);
		const wanted = spot.radius + radius;

		if (far < wanted) {
			[x, z] = far > 1e-3 ? [spot.x + dx / far * wanted, spot.z + dz / far * wanted] : [spot.x + wanted, spot.z];
		}
	}

	return isClear(x, z) ? {x, z} : null;
}

/** Which of so many looks a plant has: always the same one, and the clump stays as it is */
export const pickLook = ({turn}: Plant, count: number): number => Math.floor(turn * 1000) % count;
