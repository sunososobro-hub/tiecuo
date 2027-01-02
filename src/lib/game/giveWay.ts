// Traffic that lets somebody through who is wedged in it (#1148, W9): those around move over to their kerb, whoever stands across backs
// off. Without somebody who asks nothing of this is ever used, and the traffic is as it was. Pure numbers
import {Footprint, isOverlapping} from "./footprint";
import type {Shown, Vehicle} from "./traffic";

export interface GiveWayNumbers {
	/** Seconds one has to push in vain before they do */
	after: number;
	/** How far around the one who asks, metres, and how far over they move */
	reach: number;
	aside: number;
}

/** Somebody who cannot get on: where, and which way they want to go (0 faces +z, towards +x it grows) */
export interface Plea {
	x: number;
	z: number;
	heading: number;
	reach: number;
	aside: number;
}

/** m/s, sideways and backwards */
const Sideways = 1.1;
const Backwards = 1.5;
/** Slower than this one does not get on; once one has gone on for so many seconds, or has given up, they drive as before */
const Slow = 0.7;
const Going = 2;
const Enough = 3;
/** Metres there have to be to the one behind, and to whoever it comes back in before */
const Room = 1;
const Back = 0.4;

export interface Asking {
	/** Seconds of pushing in vain, and of driving on since then */
	stuck: number;
	on: number;
	isAsking: boolean;
}

export const createAsking = (): Asking => ({stuck: 0, on: 0, isAsking: false});

/** Every frame at the wheel. True in the one in which the others are asked */
export function stepAsking(asking: Asking, {after}: GiveWayNumbers, speed: number, throttle: number, seconds: number): boolean {
	const isPushing = Math.abs(throttle) > 0.2;
	const before = asking.isAsking;

	asking.stuck = isPushing && Math.abs(speed) < Slow ? asking.stuck + seconds : Math.abs(speed) > Going || !isPushing ? 0 : asking.stuck;
	asking.on = Math.abs(speed) > Going || !isPushing ? asking.on + seconds : 0;
	asking.isAsking = asking.stuck > after || before && asking.on < Enough;

	return asking.isAsking && !before;
}

/** Is this one to let them through */
export const isAsked = (own: Footprint, plea: Plea | null, scale: number): boolean => (
	plea !== null && Math.hypot(own.x - plea.x, own.z - plea.z) < (plea.reach + own.length / 2) * scale
);

/**
 * Moves one over, or back into its lane once nobody asks and there is room again. True while it is out of its lane or lets somebody
 * through: it does not drive on
 * @param others what does not belong to the traffic: nobody comes back into it
 * @param isFreeBehind metres it can go back
 */
export function giveWay(
	vehicle: Vehicle, own: Footprint, plea: Plea | null, others: readonly Shown[], roomBehind: () => number, seconds: number, scale: number
): boolean {
	const aside = vehicle.gaveWay ?? 0;

	if (isAsked(own, plea, scale)) {
		// along the road, either way: each to its own right. Across it that would only be farther in the way
		if (Math.abs(Math.cos(own.heading - plea.heading)) > 0.5) {
			vehicle.gaveWay = Math.min(plea.aside, aside + Sideways * seconds);

			return true;
		}

		const ahead = ((own.x - plea.x) * Math.sin(plea.heading) + (own.z - plea.z) * Math.cos(plea.heading)) / scale;

		if (ahead < 0) {
			return false;
		}

		const step = Math.min(Backwards * seconds, roomBehind() - Room);

		if (step > 0) {
			vehicle.s -= step;

			return true;
		}

		// nowhere to go back to: then on, as soon as it can
		return false;
	}

	if (aside > 0) {
		const next = Math.max(0, aside - Sideways * seconds);
		const shift = (aside - next) * scale;
		// its right is (-cos h, sin h)
		const back = {...own, x: own.x + Math.cos(own.heading) * shift, z: own.z - Math.sin(own.heading) * shift};

		if (!others.some(other => other.vehicle !== vehicle && isOverlapping(back, other, scale, Back) && !isOverlapping(own, other, scale, 0))) {
			vehicle.gaveWay = next;
		}

		return vehicle.gaveWay > 0;
	}

	return false;
}
