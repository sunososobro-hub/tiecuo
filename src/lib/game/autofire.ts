// A gun that goes on firing while the trigger is held (#571): when each round leaves, and how it climbs and scatters
// meanwhile. Pure numbers: no drawing, no engine. 自己寫 autofire: partmoor has nothing for guns yet; #567 moves it there.

import {Tuning} from "./tuning";

export interface Trigger {
	isHeld: boolean;
	/** Pressed since the last look: a tap shorter than a frame still fires once */
	isPulled: boolean;
	/** Seconds until the next round may leave */
	wait: number;
	/** 0 at rest, 1 after a long burst */
	heat: number;
	/** Seconds since the last round left */
	calm: number;
}

/** Rounds until the gun climbs and scatters its most. 估 */
const RoundsToHeat = 12;
/** After a stall no more than this many leave at once: the rest never happened */
const MostAtOnce = 3;

export const createTrigger = (): Trigger => ({isHeld: false, isPulled: false, wait: 0, heat: 0, calm: Infinity});

export function pull(trigger: Trigger): void {
	trigger.isPulled = !trigger.isHeld || trigger.isPulled;
	trigger.isHeld = true;
}

export function letGo(trigger: Trigger): void {
	trigger.isHeld = false;
}

/**
 * One frame
 * @param rounds what is left in the magazine; 0 while it is being changed
 * @returns how many rounds leave now
 */
export function stepTrigger(trigger: Trigger, seconds: number, rounds: number): number {
	const pause = 1 / Tuning.game.smgRate;
	let shots = 0;

	trigger.wait -= seconds;
	trigger.calm += seconds;

	if (trigger.isHeld || trigger.isPulled) {
		// the first one leaves at the press, the others keep the beat whatever the frames do
		while (trigger.wait <= 1e-9 && shots < rounds && shots < MostAtOnce && (trigger.isHeld || shots === 0)) {
			shots++;
			trigger.wait += pause;
		}
	}

	trigger.isPulled = false;
	trigger.wait = trigger.wait < 0 && shots === MostAtOnce ? pause : Math.max(0, trigger.wait);

	if (shots > 0) {
		trigger.heat = Math.min(1, trigger.heat + shots / RoundsToHeat);
		trigger.calm = 0;
	} else if (trigger.calm > pause * 1.2) {
		trigger.heat = Math.max(0, trigger.heat - seconds / Tuning.game.smgSettle);
	}

	return shots;
}

/** How far the muzzle has climbed, radians */
export const getClimb = ({heat}: Trigger): number => heat * Tuning.game.smgClimb;

/** Radians a round may be off the middle */
export const getSpread = ({heat}: Trigger): number => Tuning.game.smgSpread + heat * Tuning.game.smgBloom;

/** Where in that circle this one goes: more of them near the middle */
export function scatter(spread: number, random: () => number = Math.random): {yaw: number; pitch: number} {
	const angle = random() * Math.PI * 2;
	const off = random() * spread;

	return {yaw: Math.cos(angle) * off, pitch: Math.sin(angle) * off};
}
