// How far one gets before the first bite of a visit (#1295): counts only, each step told once a visit by `pressed`.
// Only 當殭屍 alone. docs/stats.md says how to read them
import {hasReached, pressed} from "../../playStats";

export type FirstStep = 'coach' | 'nocoach' | 'walk' | 'near' | 'miss' | 'refill';

/** Metres on foot that count as having moved; a longer step than `Jump` is being put elsewhere, not walking */
const Walked = 2;
const Jump = 3;

let isOn = false;
let walked = 0;
let last: {x: number; z: number} = null;

/** A game of 當殭屍 begins. `isRival`: two are playing, nothing is told */
export function beginFirstSteps(isRival: boolean): void {
	isOn = !isRival;
	walked = 0;
	last = null;
}

/** Nothing after the first bite of the visit */
export function firstStep(name: FirstStep): void {
	if (isOn && !hasReached('bite')) {
		pressed(`first-${name}`);
	}
}

/** Where the player is, in every step of the game, map units */
export function firstWalk(x: number, z: number, scale: number): void {
	const far = last ? Math.hypot(x - last.x, z - last.z) / scale : 0;
	last = {x, z};

	if (far < Jump && walked < Walked) {
		walked += far;

		if (walked >= Walked) {
			firstStep('walk');
		}
	}
}
