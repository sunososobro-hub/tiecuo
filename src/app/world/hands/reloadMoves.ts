// What the hands do while a magazine is changed (#588), in the gun's own metres (+z to the muzzle, +y up, +x to the
// left of whoever holds it): the same schedule for the hands before the eyes and for the body seen from behind (#592).
// No engine in here, so it can move to partmoor as it is.

export type Point = [number, number, number];

export interface ReloadMove {
	/** How far the gun is turned over to get at the magazine, 0 to 1 */
	tilt: number;
	/** Where the left hand is */
	hand: Point;
	/** The magazine, moved from its place in the gun; null while neither the old nor the new one is to be seen */
	magazine: Point | null;
	/** The bolt drawn back, 0 to 1 */
	rack: number;
}

/** Share of the whole at which each part ends; the sounds are heard at these too (street/sounds.js, reloadSounds) */
export const ReloadParts = {reach: 0.2, out: 0.38, fetch: 0.44, in: 0.62, toBolt: 0.72, rack: 0.84, home: 1};

/** The left hand at rest, on the upright grip under the front */
const Foregrip: Point = [0, 0.005, 0.261];
/** Around the bottom of the magazine while it sits in the gun */
const Seated: Point = [0, -0.095, 0.095];
/** Down at the belt, out of the picture */
const Belt: Point = [0.04, -0.4, 0.0];
const Bolt: Point = [0.035, 0.11, 0.035];
const BoltBack: Point = [0.035, 0.11, -0.055];

const smooth = (t: number): number => {
	const k = Math.min(1, Math.max(0, t));

	return k * k * (3 - 2 * k);
};
const between = (a: Point, b: Point, k: number): Point => <Point>a.map((v, i) => v + (b[i] - v) * smooth(k));
const span = (t: number, from: number, to: number): number => (t - from) / (to - from);
const fromSeat = (hand: Point): Point => <Point>hand.map((v, i) => v - Seated[i]);

/** @param t 0 as the change begins, 1 when it is done */
export default function getReloadMove(t: number): ReloadMove {
	const {reach, out, fetch, in: seated, toBolt, rack} = ReloadParts;
	const tilt = smooth(t / reach) * (1 - smooth(span(t, rack, 1)));

	if (t < reach) {
		return {tilt, hand: between(Foregrip, Seated, t / reach), magazine: [0, 0, 0], rack: 0};
	}

	if (t < out) {
		const hand = between(Seated, Belt, span(t, reach, out));

		return {tilt, hand, magazine: fromSeat(hand), rack: 0};
	}

	if (t < fetch) {
		return {tilt, hand: [...Belt], magazine: null, rack: 0};
	}

	if (t < seated) {
		const hand = between(Belt, Seated, span(t, fetch, seated));

		return {tilt, hand, magazine: fromSeat(hand), rack: 0};
	}

	if (t < toBolt) {
		return {tilt, hand: between(Seated, Bolt, span(t, seated, toBolt)), magazine: [0, 0, 0], rack: 0};
	}

	if (t < rack) {
		// drawn back in the first two thirds, then let fly
		const k = span(t, toBolt, rack);
		const drawn = k < 0.66 ? smooth(k / 0.66) : 1 - smooth((k - 0.66) / 0.2);

		return {tilt, hand: between(Bolt, BoltBack, k / 0.66), magazine: [0, 0, 0], rack: drawn};
	}

	return {tilt, hand: between(BoltBack, Foregrip, span(t, rack, 1)), magazine: [0, 0, 0], rack: 0};
}
