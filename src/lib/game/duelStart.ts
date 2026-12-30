// Where the zombie of the two-player round starts (#965): apart from the survivor, who stays where the game begins

interface Place {
	x: number;
	z: number;
}

export interface Land {
	/** Null where nothing is loaded */
	getHeight(x: number, z: number): number | null;
	/** Dry and under open sky */
	canStand(x: number, z: number): boolean;
}

/** Metres between two looks at the way there, and the most the ground may rise or drop between them */
const Step = 2;
const Ledge = 1;
/** Sides tried around the start: the wanted one first, then by turns left and right of it */
const Turns = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8];
/** When there is no room so far off, nearer is tried: still out of reach of the teeth */
const Shares = [1, 0.75, 0.5];

/** Whether one can go straight from `from` to `to` on dry ground under open sky, without a ledge */
function isOpenWay(land: Land, from: Place, to: Place, scale: number): boolean {
	const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / (Step * scale)));
	let last = land.getHeight(from.x, from.z);

	for (let i = 1; i <= steps; i++) {
		const x = from.x + (to.x - from.x) * i / steps;
		const z = from.z + (to.z - from.z) * i / steps;
		const height = land.getHeight(x, z);

		if (height === null || last === null || Math.abs(height - last) > Ledge * scale || !land.canStand(x, z)) {
			return false;
		}

		last = height;
	}

	return true;
}

/**
 * A spot `apart` metres from `from` with an open way back to it, or null. `scale`: map units per metre.
 * `towards`: the side tried first, an angle as atan2(z, x)
 */
export function findApart(land: Land, from: Place, apart: number, towards: number, scale: number): Place | null {
	for (const share of Shares) {
		for (const turn of Turns) {
			const angle = towards + turn * Math.PI / 8;
			const far = apart * share * scale;
			const to = {x: from.x + Math.cos(angle) * far, z: from.z + Math.sin(angle) * far};

			if (isOpenWay(land, from, to, scale)) {
				return to;
			}
		}
	}

	return null;
}
