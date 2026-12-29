// Where the dead one cannot see are (#712): which of them the trigger turns to, and which the screen's edge points at.
// Pure numbers, no drawing. `yaw` 0 looks towards +x, a quarter turn towards +z; a bearing is positive to the right.
import type {Dead} from "./dead";
import {Tuning} from "./tuning";

export const bearing = (from: {x: number; z: number}, yaw: number, to: {x: number; z: number}): number => {
	const turn = Math.atan2(to.z - from.z, to.x - from.x) - yaw;

	return Math.atan2(Math.sin(turn), Math.cos(turn));
};

/** Running at the player, or already reaching out */
export const isCharging = (dead: Dead): boolean => dead.lunge > 0 || Boolean(dead.runner && dead.goal?.run && dead.walking);

/**
 * The one to turn to while the trigger is held: none while somebody can be shot at in front, else the nearest,
 * those charging counted as closer. `clear`: no wall between
 */
export function pickThreat(herd: Dead[], me: {x: number; z: number}, yaw: number, scale: number, clear: (dead: Dead) => boolean): Dead | null {
	const {turnReach, turnFront, chargeLead} = Tuning.game;
	let best: Dead = null;
	let bestScore = Infinity;

	for (const dead of herd) {
		const distance = Math.hypot(dead.x - me.x, dead.z - me.z) / scale;

		if (distance > turnReach || !clear(dead)) {
			continue;
		}

		if (Math.abs(bearing(me, yaw, dead)) <= turnFront) {
			return null;
		}

		const score = distance - (isCharging(dead) ? chargeLead : 0);

		if (score < bestScore) {
			best = dead;
			bestScore = score;
		}
	}

	return best;
}

/** One step of the turn from `yaw` towards `to`, the short way round: how far to turn now */
export function turnStep(yaw: number, to: number, seconds: number): number {
	const off = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
	const most = Tuning.game.turnRate * seconds;

	return Math.max(-most, Math.min(most, off));
}

export interface Cue {
	bearing: number;
	/** 0 to 1, more the closer */
	strength: number;
}

/**
 * Edges of the screen to redden: those out of sight that have just been heard, are coming, or are close; only the
 * nearest few, and one for those that lie the same way
 */
export function findCues(
	herd: Dead[], me: {x: number; z: number}, yaw: number, scale: number, halfView: number, heard: (dead: Dead) => boolean
): Cue[] {
	const {cueNear, cueFar, cueCount} = Tuning.game;
	const cues: Cue[] = [];
	const near = herd
		.map(dead => ({dead, distance: Math.hypot(dead.x - me.x, dead.z - me.z) / scale}))
		.filter(({dead, distance}) => distance <= cueNear || distance <= cueFar && (Boolean(dead.goal?.run && dead.walking) || heard(dead)))
		.sort((a, b) => a.distance - b.distance);

	for (const {dead, distance} of near) {
		const to = bearing(me, yaw, dead);

		if (Math.abs(to) <= halfView || cues.some(cue => Math.abs(Math.atan2(Math.sin(to - cue.bearing), Math.cos(to - cue.bearing))) < 0.6)) {
			continue;
		}

		cues.push({bearing: to, strength: Math.min(1, Math.max(0.25, 1 - (distance - 2) / (cueFar - 2)))});

		if (cues.length >= cueCount) {
			break;
		}
	}

	// the loop looks only after a push: with `cueCount` 0 one would be left
	return cues.slice(0, cueCount);
}
