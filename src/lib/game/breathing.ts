// The player's breathing inside the helmet (#491): when the next breath comes and how hard. Pure numbers, all 估.
// The sound is mask_breath in street/sounds.js.

export interface Strain {
	/** One of the dead is after the player */
	chased: boolean;
	hurt: boolean;
	/** Little health left (#556) */
	low: boolean;
	/** Out of stamina */
	tired: boolean;
}

export interface Breath {
	/** Share of the sound's own level */
	volume: number;
	/** Speed it is played at */
	rate: number;
}

/** Seconds between two breaths, loudness and playing speed: at rest and at the hardest */
const Calm = {every: 4.2, volume: .3, rate: .92};
const Hard = {every: 1.25, volume: 1.4, rate: 1.18};
/** How hard each makes one breathe, 0 to 1; the strongest counts */
const Weight = {chased: .7, hurt: .5, tired: .8, low: 1};
/** Seconds to work up to the hardest, and to calm down from it */
const RiseTime = 3;
const FallTime = 12;

const mix = (from: number, to: number, share: number): number => from + (to - from) * share;

/** Share of the loudness left with the camera behind the shoulder (#507). 估 */
const ThirdPersonLoudness = .35;

/** @param view 0 through the player's own eyes, 1 behind the shoulder */
export const getBreathLoudness = (view: number): number => mix(1, ThirdPersonLoudness, view);

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createBreathing() {
	let effort = 0;
	/** Share of the way to the next breath */
	let next = 0;

	return {
		/** @param run 0 walking or standing, 1 at full run. Returns the breath that starts now, or null */
		update(seconds: number, run: number, {chased, hurt, tired, low}: Strain): Breath {
			const wanted = Math.max(run, chased ? Weight.chased : 0, hurt ? Weight.hurt : 0, tired ? Weight.tired : 0, low ? Weight.low : 0);
			effort = wanted > effort ? Math.min(wanted, effort + seconds / RiseTime) : Math.max(wanted, effort - seconds / FallTime);
			next += seconds / mix(Calm.every, Hard.every, effort);

			if (next < 1) {
				return null;
			}

			next %= 1;

			return {volume: mix(Calm.volume, Hard.volume, effort), rate: mix(Calm.rate, Hard.rate, effort)};
		}
	};
}
