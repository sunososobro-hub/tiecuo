import {createRandom} from "~/app/three/reef/standIns";

// Where the reef grows (#1032): in clumps, each square of the sea always the same, so that only those near the swimmer
// have to be drawn

export const ReefKinds = ['coral', 'fan', 'tube', 'barrel', 'grass', 'rock'] as const;
export type ReefKind = typeof ReefKinds[number];

/** Meters of one square; it has one clump or none */
export const ReefCell = 7;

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

	if (random() < 0.25) {
		return [];
	}

	const clump = Clumps[Math.floor(random() * Clumps.length)];
	const [x, z] = [(i + 0.2 + random() * 0.6) * ReefCell, (j + 0.2 + random() * 0.6) * ReefCell];
	const count = 5 + Math.floor(random() * 8);

	return Array.from({length: count}, () => {
		const [angle, far] = [random() * Math.PI * 2, random() * random() * 3.2];
		const kind = clump[Math.floor(random() * clump.length)];

		return {
			kind, x: x + Math.cos(angle) * far, z: z + Math.sin(angle) * far,
			turn: random() * Math.PI * 2, size: 0.7 + random() * 0.8
		};
	});
}
