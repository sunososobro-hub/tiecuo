// The bags that lie at the roadside once the garbage truck stays away (#1148, W6): always in the same places, and more from day to day.
// Only from the day it stopped, so nothing is kept. Pure numbers
import {share} from "../ledger";
import type {Lane} from "../traffic";
import {getRoadKey} from "./jam";
import {placeOn} from "./streetPath";
import type {TownNumbers} from "./town";

export interface HeapSpot {
	x: number;
	z: number;
	heading: number;
	/** 0..1, its own: how fast it grows */
	draw: number;
}

/** One pile of bags, as it is drawn */
export interface Pile {
	x: number;
	z: number;
	heading: number;
	/** Times the size of the model */
	size: number;
}

/** From the edge of the road to the middle of the bags, metres */
const OffRoad = 0.95;

/** Where bags may lie along one road, on both sides of it. Whether there is room is asked of the town */
export function getHeapSpots(lane: Lane, {rubbish}: TownNumbers, seed: number, scale: number): HeapSpot[] {
	const {road: {points, half, isBridge}, length} = lane;

	if (isBridge) {
		return [];
	}

	const key = getRoadKey(lane);
	const runs = points.reduce((list: number[], [x, z], i) => [...list, i ? list[i - 1] + Math.hypot(x - points[i - 1][0], z - points[i - 1][1]) / scale : 0], []);
	const path = {points, runs, halves: points.slice(1).map(() => half / scale), length, at: 0, away: 0, scale};

	return Array.from({length: Math.floor(length / rubbish.every)}, (_, i) => {
		const draw = (what: string): number => share(`${seed} ${key} heap ${i} ${what}`);
		const side = draw('side') < 0.5 ? 1 : -1;

		return {...placeOn(path, (i + 0.15 + 0.7 * draw('at')) * rubbish.every, side * (half / scale + OffRoad)), draw: draw('size')};
	});
}

/** How much lies in one place, in piles: none until the truck stays away, and it never gets less */
export function getHeapSize({rubbish}: TownNumbers, begun: Record<string, number>, day: number, draw: number): number {
	const stopped = begun.garbageStops;

	return stopped === undefined || day < stopped ? 0 : Math.min(rubbish.piles, rubbish.first * (0.6 + 0.8 * draw) + (day - stopped) * rubbish.perDay * (0.6 + 0.8 * draw));
}

/** 估：這麼久以內冒出來的算剛出現，天 */
const New = 0.12;

/** The first of its piles that were not there a moment ago: they may not come into sight all at once (W7) */
export const getNewPiles = (numbers: TownNumbers, begun: Record<string, number>, day: number, draw: number): number => (
	Math.ceil(getHeapSize(numbers, begun, day - New, draw))
);

/** The piles of one heap: one after the other grows, side by side along the road */
export function getPiles({x, z, heading, draw}: HeapSpot, size: number, scale: number): Pile[] {
	return Array.from({length: Math.ceil(size)}, (_, i) => {
		const along = (Math.ceil(i / 2) * (i % 2 ? 1 : -1)) * 1.25 * scale;

		return {
			x: x + Math.sin(heading) * along, z: z + Math.cos(heading) * along,
			// the long side of the bags lies along the road
			heading: heading + Math.PI / 2 + (((draw * 7 + i * 0.37) % 1) - 0.5) * 0.7 + (i % 2 ? Math.PI : 0),
			size: 0.55 + 0.45 * Math.min(1, size - i)
		};
	});
}
