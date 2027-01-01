// Indoors (#821): somebody who is down takes far more room than the body's middle. On the back or on the seat with the
// legs out, they turn, and shift if need be, so that no arm or leg is drawn in a wall or a piece of furniture
import type {InfectionWorld, Point} from "./infection";

export type Down = 'lying' | 'sitting';

/**
 * Points that the drawn body covers, metres from where it stands: [ahead, to the side]. Measured from the library's motions
 * (`Turn`, `Scoot`); `reach.test.ts` holds them to those
 */
export const Footprints: Record<Down, [number, number][]> = {
	// on the back, the head behind, the arms spread
	lying: [[-0.2, 0.25], [-0.2, -0.25], [-0.6, 0], [-0.6, 0.4], [-0.6, -0.4], [-0.95, 0.4], [-0.95, -0.4], [-1.5, 0.65], [-1.5, -0.65], [-1.2, 0], [-1.2, 0.75], [-1.2, -0.75], [-1.8, 0], [-1.8, 0.35], [-1.8, -0.35]],
	// on the seat, the legs out in front
	sitting: [[0, 0.2], [0, -0.2], [0.6, 0.25], [0.6, -0.25], [1.2, 0.25], [1.2, -0.25], [1.2, 0], [1.7, 0]]
};

/** Each point is looked at with this much round it, metres */
export const Limb = 0.1;

const Turns = 16;
/** How far one may shift to find the room, metres */
const Shifts = [0, 0.3, 0.6, 0.9];

const isFree = (at: Point, radius: number, world: InfectionWorld): boolean => {
	const to = world.push(at, at.x, at.z, radius * world.scale);

	return Math.hypot(to.x - at.x, to.z - at.z) < 0.02 * world.scale;
};

/** How many of the points are in something, or behind a wall */
export function countIn(one: Point, heading: number, down: Down, world: InfectionWorld): number {
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];

	return Footprints[down].filter(([ahead, side]) => {
		const at = {
			x: one.x + (sin * ahead + cos * side) * world.scale, z: one.z + (cos * ahead - sin * side) * world.scale, stands: one.stands
		};

		return !isFree(at, Limb, world) || !world.canSee(one, at);
	}).length;
}

/** The heading nearest the wanted one with the fewest points in something */
export function turnToFit(one: Point, wanted: number, down: Down, world: InfectionWorld): {heading: number; count: number} {
	let best = {heading: wanted, count: Infinity};

	for (let i = 0; i < Turns && best.count > 0; i++) {
		// left and right of the wanted one in turn
		const heading = wanted + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI * 2 / Turns;
		const count = countIn(one, heading, down, world);

		if (count < best.count) {
			best = {heading, count};
		}
	}

	return best;
}

/**
 * Turns where one is; only with no room at all that way, shifts a little too. Indoors only.
 * False, and nothing moved, when there is no room to get down: then one stays on the feet (`upright`)
 */
export function layDown(one: Point & {heading: number}, down: Down, world: InfectionWorld): boolean {
	if (one.stands === undefined) {
		return true;
	}

	for (const shift of Shifts) {
		for (let i = 0; i < (shift ? Turns : 1); i++) {
			const angle = i / Turns * Math.PI * 2;
			const at = {x: one.x + Math.sin(angle) * shift * world.scale, z: one.z + Math.cos(angle) * shift * world.scale, stands: one.stands};

			// the body has room there on the same floor, and it is no way through a wall
			const floor = world.floor ? world.floor(at.x, at.z, at.stands) : at.stands;

			// upstairs there is nothing to lie on beyond the floor (#1198)
			if (shift && (floor === undefined || Math.abs(floor - at.stands) > 0.02 * world.scale || !isFree(at, 0.2, world) || !world.canSee(one, at))) {
				continue;
			}

			const fit = turnToFit(at, one.heading, down, world);

			if (fit.count === 0) {
				Object.assign(one, {x: at.x, z: at.z, heading: fit.heading});

				return true;
			}
		}
	}

	return false;
}
