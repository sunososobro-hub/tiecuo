// A car is taken from its driver before the player's eyes, once (#1148, W6): it has to stop, two run up to it, the driver is pulled out and
// it drives off. All of it by the seconds since it began. Never the player's own car. Pure numbers
import {CarKinds} from "../cars";
import {getFootprint, Placed, Vehicle} from "../traffic";
import type {Footprint} from "../footprint";
import {isOverlapping} from "../footprint";
import {getHalf, placeLong, placeOn, StreetPath} from "./streetPath";

export interface Theft {
	street: StreetPath;
	isForward: boolean;
	/** Metres driven from where the car comes from to where it stops */
	stop: number;
	/** Metres driven to where it is gone from sight: the end of the street, or something in its way far down it */
	end: number;
	/** In its own half of the road, or 0 in the middle */
	lane: number;
	vehicle: Vehicle;
}

export interface Actor extends Placed {
	id: 'driver' | 'thief' | 'helper';
	walking: boolean;
	isRunning: boolean;
}

/** Seconds from the start at which each thing happens */
export const TheftTimes = {stops: 5, there: 8.5, out: 11, inside: 15, goes: 16, leaves: 27, over: 60};
/** So far back the car comes from, metres */
const Approach = 34;
/** Farther than this from the player it may appear in plain sight, metres */
const Unseen = 42;
/** And at least so far it has to get away, metres */
const Away = 48;
/** Metres before the player at which it stops, or past them; what is tried first comes first */
const Stops = [16, -14, 20, -18, 24, 12, -22, 28];
const Reach = 1.15;

const bodyOf = (name: string): number => CarKinds.findIndex(({body}) => body === name);

/** On the street before the player, with the car coming towards them or past them. Null without a clear way */
export function planTheft(street: StreetPath, blocks: readonly Footprint[], draw: number, isInView: (at: Placed) => boolean): Theft | null {
	const kind = bodyOf(draw < 0.5 ? 'sedan_body' : 'suv_family');
	const {length, paints} = CarKinds[kind];
	const vehicle: Vehicle = {type: 'car', kind, paint: Math.floor(draw * 7919) % paints.length, rider: 0, length, s: 0, forward: true, left: false, askew: 0};

	for (const before of Stops) {
		for (const [isForward, lane] of [[true, 1], [false, 1], [true, 0], [false, 0]] as [boolean, number][]) {
			const stop = (isForward ? street.at : street.length - street.at) - before;
			const theft: Theft = {street, isForward, stop, end: street.length, lane, vehicle};

			if (stop < Approach + 1 || street.length - stop < Away || !isInView(placeCar(theft, stop))) {
				continue;
			}

			// not out of thin air: from far off, or from behind the player
			if (before + Approach < Unseen && isInView(placeCar(theft, stop - Approach))) {
				continue;
			}

			for (let run = stop - Approach; run < street.length; run += 2) {
				const own = getFootprint(vehicle, placeCar(theft, run));

				if (blocks.some(block => isOverlapping(own, block, street.scale, 0.2))) {
					theft.end = run - 3;
					break;
				}
			}

			if (theft.end >= stop + Away) {
				return theft;
			}
		}
	}

	return null;
}

function getLane({street, vehicle, lane}: Theft, s: number): number {
	const half = getHalf(street, s);

	return lane * Math.min(half / 2, Math.max(0, half - CarKinds[vehicle.kind].width / 2 - 0.3));
}

function placeCar(theft: Theft, run: number): Placed {
	const {street, isForward, vehicle} = theft;

	return placeLong(street, isForward ? run : street.length - run, vehicle.length, s => (isForward ? 1 : -1) * getLane(theft, s), isForward);
}

/** Metres the car has driven at `t`, or null once it is out of the street */
function getRun({end, stop}: Theft, t: number): number | null {
	const {stops, goes} = TheftTimes;

	if (t < stops) {
		// brakes to a stop
		return stop - Approach * (1 - t / stops) ** 1.6;
	}

	const run = stop + (t > goes ? Math.min(3.2 * (t - goes) ** 2, 30 + 17 * (t - goes - 3)) : 0);

	return run < end ? run : null;
}

/** Everything of it at `t` seconds: the car, and who is to be seen */
export function getTheft(theft: Theft, t: number): {car: Placed | null; people: Actor[]; isOver: boolean} {
	const {street, isForward, stop, vehicle} = theft;
	const {there, out, inside, leaves, over} = TheftTimes;
	const sign = isForward ? 1 : -1;
	const half = getHalf(street, isForward ? stop : street.length - stop);
	const lane = getLane(theft, isForward ? stop : street.length - stop);
	const beside = CarKinds[vehicle.kind].width / 2 + 0.42;
	// along the way of the car from where it stops, and to its right: the driver sits at the left
	const at = (ahead: number, aside: number): Placed => {
		const {x, z, heading} = placeOn(street, (isForward ? stop : street.length - stop) + ahead * sign, aside * sign);

		return {x, z, heading: heading + (isForward ? 0 : Math.PI)};
	};
	type Leg = [number, number, number];
	const door: [number, number] = [0.35, lane - beside];
	const ways: Record<Actor['id'], {from: number; to: number; legs: Leg[]; looks: [number, number]}> = {
		// from the other side of the road to the driver's door
		thief: {from: 2.5, to: inside, legs: [[2.5, 7.5, -half - 1.1], [there, 1.0, door[1] - 0.1], [inside - 1.2, 1.0, door[1] - 0.1], [inside, 0.3, door[1] + 0.1]], looks: [0.2, lane]},
		helper: {from: 3, to: inside + 0.4, legs: [[3, 8.5, half + 1.1], [there + 0.6, 0.4, lane + beside + 0.15], [inside + 0.4, 0.4, lane + beside]], looks: [0.2, lane]},
		// stands there, is pushed back, runs after it for a bit, and goes to the side of the road
		driver: {from: out, to: over, legs: [
			[out, door[0], door[1]], [out + 0.9, -1.2, door[1] - Reach], [TheftTimes.goes + 0.4, -1.2, door[1] - Reach], [TheftTimes.goes + 4.4, 11, lane - 0.4],
			[leaves, 11, lane - 0.4], [leaves + 5, 14, half + 1.1], [over, 14 + 1.2 * (over - leaves - 5), half + 1.1]
		], looks: [60, lane]}
	};
	const people = (Object.keys(ways) as Actor['id'][]).filter(id => t >= ways[id].from && t < ways[id].to).map((id): Actor => {
		const {legs, looks} = ways[id];
		const i = Math.max(1, legs.findIndex(([time]) => time > t));
		const [[t0, a0, b0], [t1, a1, b1]] = [legs[i - 1], legs[i]];
		const part = (t - t0) / (t1 - t0);
		const spot = at(a0 + (a1 - a0) * part, b0 + (b1 - b0) * part);
		const speed = Math.hypot(a1 - a0, b1 - b0) / (t1 - t0);
		const to = speed > 0.1 ? at(a1, b1) : at(...looks);

		return {...spot, id, heading: Math.atan2(to.x - spot.x, to.z - spot.z), walking: speed > 0.1, isRunning: speed > 2};
	});
	const run = getRun(theft, t);

	return {car: run === null ? null : placeCar(theft, run), people, isOver: t >= over};
}
