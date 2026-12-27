// ?debug (#338): a game to try things in, with a save of its own. The rules are those of the real game; here is only
// what sets their numbers. Without ?debug in the address nothing of this runs.

import {ArmKind, ArmKinds, Arms, hasRoomForArm} from "./arms";
import {MaxRounds, Rounds} from "./guns";
import {isGun} from "./fight";
import {createHealth, Health} from "./health";
import {Survivor} from "./hunger";
import {isNight} from "./night";
import type {Storage} from "./slots";
import {Tuning} from "./tuning";

export const isDebugAddress = (search: string): boolean => new URLSearchParams(search).has('debug');

/** Everything the test game keeps has this in front of its name, so it never meets the real one */
const Prefix = 'debug.';
const Immortal = 'immortal';

export const createDebugStorage = (storage: Storage): Storage => ({
	getItem: key => storage.getItem(Prefix + key),
	setItem: (key, value) => storage.setItem(Prefix + key, value),
	removeItem: key => storage.removeItem(Prefix + key)
});

export const readImmortal = (storage: Storage): boolean => storage.getItem(Immortal) === '1';

export function writeImmortal(storage: Storage, on: boolean): void {
	if (on) {
		storage.setItem(Immortal, '1');
	} else {
		storage.removeItem(Immortal);
	}
}

export const DebugDays = [1, 2, 3];
/** The game opens here: the dead are out, it is light and the doors of the police stations are open */
export const FirstDebugDay = 2;
const MaxDead = 20;

/** Seconds into the story. Each day starts in the dark, the first one has no night */
export function storyAt(dayNumber: number, night: boolean, day: number): number {
	const start = (dayNumber - 1) * day;

	return start === 0 ? 0 : start + day * (night ? Tuning.game.nightShare / 3 : Tuning.game.nightShare + 0.02);
}

export interface DebugStart {
	day: number;
	night: boolean;
	arm: ArmKind | null;
	/** How many of the dead stand there at once */
	dead: number;
}

/** What the address asks for: ?debug&day=3&night&arm=pistol&dead=5. Whatever makes no sense is left out */
export function readDebugStart(search: string): DebugStart {
	const query = new URLSearchParams(search);
	const day = Number(query.get('day'));
	const dead = Math.floor(Number(query.get('dead')));

	return {
		day: DebugDays.includes(day) ? day : FirstDebugDay,
		night: query.has('night') && query.get('night') !== '0',
		arm: ArmKinds.find(kind => kind === query.get('arm')) ?? null,
		dead: dead > 0 ? Math.min(MaxDead, dead) : 0
	};
}

/** The night of the fixed pictures: 23:00 in Taiwan */
const FixedNight = Date.parse('2026-12-26T15:00:00Z');

export interface SkyStart {
	/** As in the time panel: 0 follows the clock, 1 is the fixed morning sun */
	mode: number;
	time: number;
	/** How fast the clock goes */
	multiplier: number;
}

/**
 * The sky and the sun go with the real time. The test game stands still instead, so two pictures from one spot can be
 * compared (#420): always the same sun by day, or the same night with &night
 */
export function skyStart(search: string, now: number): SkyStart {
	if (!isDebugAddress(search)) {
		return {mode: 0, time: now, multiplier: 1};
	}

	return readDebugStart(search).night ?
		{mode: 0, time: FixedNight, multiplier: 0} :
		{mode: 1, time: now, multiplier: 0};
}

export const whenIs = (story: number, day: number): {day: number; night: boolean} => (
	{day: Math.floor(story / day) + 1, night: isNight(story, day)}
);

/** Into the hands with full pockets; when both are full, the others are dropped */
export function giveArm(arms: Arms, rounds: Rounds, kind: ArmKind): void {
	if (!arms[kind]) {
		for (const other of ArmKinds) {
			if (!hasRoomForArm(arms)) {
				arms[other] = 0;
			}
		}

		arms[kind] = 1;
	}

	if (isGun(kind)) {
		rounds[kind] = MaxRounds[kind];
	}
}

/** Full, and up again if it was over */
export function fill(survivor: Survivor): void {
	survivor.food = 1;
	delete survivor.cause;
}

export function heal(health: Health): void {
	Object.assign(health, {...createHealth(), medicine: health.medicine});
}

/** Called before hunger and wounds go on by `seconds`: neither can end it in that time */
export function keepAlive(survivor: Survivor, health: Health, seconds: number): void {
	survivor.food = Math.max(survivor.food, 0.01);
	delete survivor.cause;
	health.left = Math.max(health.left, seconds + 1);
}
