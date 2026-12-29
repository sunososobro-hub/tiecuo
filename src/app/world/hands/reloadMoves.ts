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
	/** How far the left hand is turned to reach in from the side, 0 to 1: over the feed of a belt */
	across: number;
}

/** Share of the whole at which each part ends; the sounds are heard at these too (street/sounds.js, reloadSounds) */
export const ReloadParts = {reach: 0.2, out: 0.38, fetch: 0.44, in: 0.62, toBolt: 0.72, rack: 0.84, home: 1};

/** Where the left hand goes on one kind of gun */
interface Places {
	/** At rest, under the front */
	rest: Point;
	/** Around the bottom of the magazine while it sits in the gun */
	seated: Point;
	bolt: Point;
	boltBack: Point;
}

const Magazine: Places = {
	// on the upright grip
	rest: [0, 0.005, 0.261], seated: [0, -0.095, 0.095], bolt: [0.035, 0.11, 0.035], boltBack: [0.035, 0.11, -0.055]
};
/** A belt (#842): its box hangs on the left and comes off with it; last the belt is pressed into the feed */
const BeltBox: Places = {
	rest: [0, 0.02, 0.3], seated: [0.063, -0.1, 0.09], bolt: [0.04, 0.165, 0.1], boltBack: [0.03, 0.13, 0.08]
};
/** What the left hand holds at rest */
export const getRest = (isBelt: boolean): Point => (isBelt ? BeltBox : Magazine).rest;
/** Down at the belt, out of the picture */
const Belt: Point = [0.04, -0.4, 0.0];

const smooth = (t: number): number => {
	const k = Math.min(1, Math.max(0, t));

	return k * k * (3 - 2 * k);
};
const between = (a: Point, b: Point, k: number): Point => <Point>a.map((v, i) => v + (b[i] - v) * smooth(k));
const span = (t: number, from: number, to: number): number => (t - from) / (to - from);

/**
 * @param t 0 as the change begins, 1 when it is done
 * @param isBelt the gun is fed from a belt in a box on its side
 */
export default function getReloadMove(t: number, isBelt: boolean = false): ReloadMove {
	const {rest: Foregrip, seated: Seated, bolt: Bolt, boltBack: BoltBack} = isBelt ? BeltBox : Magazine;
	const fromSeat = (hand: Point): Point => <Point>hand.map((v, i) => v - Seated[i]);
	const {reach, out, fetch, in: seated, toBolt, rack} = ReloadParts;
	const tilt = smooth(t / reach) * (1 - smooth(span(t, rack, 1)));
	const across = isBelt ? smooth(span(t, seated, toBolt)) * (1 - smooth(span(t, rack, 1))) : 0;

	if (t < reach) {
		return {tilt, hand: between(Foregrip, Seated, t / reach), magazine: [0, 0, 0], rack: 0, across};
	}

	if (t < out) {
		const hand = between(Seated, Belt, span(t, reach, out));

		return {tilt, hand, magazine: fromSeat(hand), rack: 0, across};
	}

	if (t < fetch) {
		return {tilt, hand: [...Belt], magazine: null, rack: 0, across};
	}

	if (t < seated) {
		const hand = between(Belt, Seated, span(t, fetch, seated));

		return {tilt, hand, magazine: fromSeat(hand), rack: 0, across};
	}

	if (t < toBolt) {
		return {tilt, hand: between(Seated, Bolt, span(t, seated, toBolt)), magazine: [0, 0, 0], rack: 0, across};
	}

	if (t < rack) {
		// drawn back in the first two thirds, then let fly
		const k = span(t, toBolt, rack);
		const drawn = k < 0.66 ? smooth(k / 0.66) : 1 - smooth((k - 0.66) / 0.2);

		return {tilt, hand: between(Bolt, BoltBack, k / 0.66), magazine: [0, 0, 0], rack: drawn, across};
	}

	return {tilt, hand: between(BoltBack, Foregrip, span(t, rack, 1)), magazine: [0, 0, 0], rack: 0, across};
}
