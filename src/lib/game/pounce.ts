// The player's dash at one of the living seen ahead (#851): by itself, for a few seconds, faster than they run, then a rest.
// Pure numbers: no drawing. The numbers are `tuning.chase` of config.json
// 自己寫 pounce：partmoor 沒有衝刺、冷卻的零件；只有這個模式用
import {Tuning} from './tuning';

export interface Pounce {
	/** Seconds of the dash left, and until the next one may start */
	left: number;
	wait: number;
	/** Share of the usual walk and run while it lasts */
	share: number;
}

export const createPounce = (): Pounce => ({left: 0, wait: 0, share: 1});

interface Point {
	x: number;
	z: number;
}

/** Whether `prey` is far enough to be run at, near enough and ahead. `heading`: atan2(dx, dz) of the view */
export function isPrey(me: Point, heading: number, prey: Point, scale: number): boolean {
	const far = Math.hypot(prey.x - me.x, prey.z - me.z) / scale;
	const off = Math.atan2(prey.x - me.x, prey.z - me.z) - heading;

	return far >= Tuning.chase.pounceFrom && far <= Tuning.chase.pounceReach &&
		Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= Tuning.chase.pounceHalf;
}

/**
 * One step of time. `isSeen`: somebody is ahead and in sight. `speed`: metres a second the player makes now, `usual`: the
 * share of walk and run he has without a dash. True when a dash starts
 */
export function updatePounce(one: Pounce, isSeen: boolean, speed: number, usual: number, seconds: number): boolean {
	const {pounceSeconds, pounceRest, pounceSpeed} = Tuning.chase;
	one.wait = Math.max(0, one.wait - seconds);

	if (one.left > 0) {
		one.left = Math.max(0, one.left - seconds);
		return false;
	}

	// only one who is on the move dashes
	if (!isSeen || one.wait > 0 || speed < 0.5) {
		return false;
	}

	one.left = pounceSeconds;
	one.wait = pounceSeconds + pounceRest;
	// from a walk or a run, the dash is as fast
	one.share = Math.max(usual, usual * pounceSpeed / Math.max(speed, 1));

	return true;
}

export const paceOf = (one: Pounce, usual: number): number => one.left > 0 ? one.share : usual;
