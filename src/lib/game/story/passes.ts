// Those who come down the street by themselves in the survival story (#1148, W6): the garbage truck at its hours, riders who deliver, and
// ambulances. First more of them, then none. Which hours is settled by the seed and the day; here is also how one drives by. Pure numbers
import {CarKinds} from "../cars";
import {Footprint, isInTheWay, isOverlapping} from "../footprint";
import {share} from "../ledger";
import {getFootprint, Placed, ScooterKinds, Vehicle} from "../traffic";
import type {TownNumbers} from "./town";
import {getHalf, placeLong, StreetPath} from "./streetPath";

type Begun = Record<string, number>;

export type PassKind = 'garbage' | 'delivery' | 'ambulance';
export const PassKinds: PassKind[] = ['garbage', 'delivery', 'ambulance'];

/** From this event on that kind is not seen again */
export const PassEnds: Record<PassKind, string> = {garbage: 'garbageStops', delivery: 'deliveryStops', ambulance: 'policeGone'};

/** Hours of the day in which they come, as shares of a day that begins at sunrise; `light` is the share of it that is light */
const getHours = (kind: PassKind, light: number): [number, number] => (
	kind === 'garbage' ? [0.04, light * 0.95] : kind === 'delivery' ? [0.06, light + 0.14] : [0, 1]
);

/** When one of a kind comes on day `date` (whole), as long as it is stage `stage`: the same for the same seed, in order */
export function getPassDays(numbers: TownNumbers, begun: Begun, stage: string, seed: number, date: number, light: number, kind: PassKind): number[] {
	// more of them only once it is said that there are more
	const rate = kind === 'ambulance' && begun.ambulances === undefined ? Object.values(numbers.ambulance)[0] : numbers[kind as 'delivery'][stage] ?? 0;
	const count = Math.round(kind === 'garbage' ? numbers.garbage.perDay : rate);
	const [from, to] = getHours(kind, light);

	return Array.from({length: count}, (_, i) => date + from + (to - from) * (i + 0.15 + 0.7 * share(`${seed} ${kind} ${date} ${i}`)) / count)
		.filter(day => !(day >= begun[PassEnds[kind]]));
}

/** Those who are due after `from` and not after `to`. Nothing is made up for a night slept through: whoever came then has passed */
export function getDue(numbers: TownNumbers, begun: Begun, stage: string, seed: number, from: number, to: number, light: number): PassKind[] {
	return PassKinds.filter(kind => [Math.floor(from), Math.floor(to)].filter((date, i, all) => all.indexOf(date) === i)
		.some(date => getPassDays(numbers, begun, stage, seed, date, light, kind).some(day => day > from && day <= to)));
}

/** One of them on its way */
export interface Pass {
	kind: PassKind;
	vehicle: Vehicle;
	street: StreetPath;
	isForward: boolean;
	/** In its own half of the road, or 0 in the middle, past what stands on both sides */
	lane: number;
	/** Metres from where it came */
	run: number;
	/** Metres to the next place where the truck stops for the bags, and seconds it still stands */
	toStop: number;
	rest: number;
	/** Seconds it has been waiting for what is in its way */
	held: number;
}

const bodyOf = (name: string): number => CarKinds.findIndex(({body}) => body === name);

export function createPassVehicle(kind: PassKind, draw: number): Vehicle {
	const rider = Math.floor(draw * 977);

	if (kind === 'delivery') {
		return {type: 'scooter', kind: rider % ScooterKinds, paint: 0, rider, length: 1.9, s: 0, forward: true, left: false, askew: 0};
	}

	const index = bodyOf(kind === 'garbage' ? 'truck_garbage' : 'ambulance');

	return {type: 'car', kind: index, paint: 0, rider, length: CarKinds[index].length, s: 0, forward: true, left: false, askew: 0};
}

export function placePass({vehicle, street, isForward, lane, run}: Pass, ahead: number = 0): Placed {
	const s = isForward ? run + ahead : street.length - run - ahead;
	const aside = (at: number): number => {
		const half = getHalf(street, at);
		// the whole of it on the road, also where that is narrow
		const room = Math.max(0, half - (vehicle.type === 'car' ? CarKinds[vehicle.kind].width : 0.7) / 2 - 0.2);

		return (isForward ? 1 : -1) * Math.min(half / 2, room) * lane;
	};

	return placeLong(street, s, vehicle.length, aside, isForward);
}

/** Metres between two places looked at when it is tried whether there is a way through */
const Probe = 2;

/**
 * From the far end of the street, the way where nothing stands. Null: there is no way through, or it would appear before one's eyes
 * @param least and `most`: metres from the place the street was asked for to where it comes from, and as far it is seen to drive on
 */
export function planPass(
	kind: PassKind, street: StreetPath, blocks: readonly Footprint[], draw: number, least: number, most: number, toStop: number = 0
): Pass | null {
	const ways: [boolean, number][] = [[true, 1], [false, 1], [true, 0], [false, 0]];

	// not always from the same side
	if (draw < 0.5) {
		[ways[0], ways[1], ways[2], ways[3]] = [ways[1], ways[0], ways[3], ways[2]];
	}

	for (const [isForward, lane] of ways) {
		const pass: Pass = {kind, vehicle: createPassVehicle(kind, draw), street, isForward, lane, run: 0, toStop, rest: 0, held: 0};
		const here = isForward ? street.at : street.length - street.at;

		pass.run = Math.max(0, here - most);

		if (here < least) {
			continue;
		}

		let isClear = true;

		for (let {run} = pass; isClear && run <= Math.min(street.length, here + most); run += Probe) {
			const own = getFootprint(pass.vehicle, placePass({...pass, run}));
			isClear = !blocks.some(block => isOverlapping(own, block, street.scale, 0.15));
		}

		if (isClear) {
			return pass;
		}
	}

	return null;
}

/** It gives up waiting behind something that will not go away, and is gone once nobody looks */
const Patience = 25;
/** Metres kept to what stands before it */
const Gap = 2.5;

/**
 * Drives on. False when it is through
 * @param inTheWay whoever drives or stands there, and the player, as footprints
 */
export function movePass(pass: Pass, {garbage}: TownNumbers, seconds: number, inTheWay: readonly Footprint[], isSeen: (at: Placed) => boolean): boolean {
	const {kind, vehicle, street} = pass;
	const at = placePass(pass);

	if (pass.run >= street.length || pass.held > Patience && !isSeen(at)) {
		return false;
	}

	if (pass.rest > 0) {
		pass.rest -= seconds;

		return true;
	}

	const own = getFootprint(vehicle, at);
	const nose = getFootprint(vehicle, placePass(pass, Gap));

	if (inTheWay.some(one => isInTheWay(own, one, street.scale, Gap) || isOverlapping(nose, one, street.scale) && !isOverlapping(own, one, street.scale))) {
		pass.held += seconds;

		return true;
	}

	const step = (kind === 'garbage' ? garbage.kmh : kind === 'ambulance' ? 50 : 32) / 3.6 * seconds;

	pass.held = 0;
	pass.run += step;
	pass.toStop -= step;

	if (kind === 'garbage' && pass.toStop <= 0) {
		pass.toStop = garbage.stopEvery;
		pass.rest = garbage.stopSeconds;
	}

	return true;
}
