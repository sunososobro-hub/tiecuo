// One blow on the map (#37). The numbers of a fight are those of `/street/` (street/melee.js): here only the map's
// units and compass are turned into its own.

import {createFighter, reached, BLOW, WEAPONS} from "../../street/melee";
import {blowSounds} from "../../street/sounds";
import {ArmKind, ArmKinds, ArmLabels, Arms} from "./arms";

/** Whatever can be hit: the dead on the map. Places in map units */
export interface Target {
	x: number;
	z: number;
}

export type Fighter = ReturnType<typeof createFighter>;

/** null is the bare hand */
export type Held = ArmKind | null;

export {createFighter};

export const getBlow = (held: Held): typeof BLOW => held ? WEAPONS[ArmLabels[held]] : BLOW;

export const getHeldLabel = (held: Held): string => held ? ArmLabels[held] : '空手';

/** What is in the hands: the choice as long as it is still carried, the best carried one otherwise */
export function getHeld(arms: Arms, choice?: Held): Held {
	if (choice === null || (choice && arms[choice])) {
		return choice;
	}

	return ArmKinds.find(kind => arms[kind]) ?? null;
}

/** The next of what is carried, the bare hand at the end */
export function nextHeld(arms: Arms, held: Held): Held {
	const choices: Held[] = [...ArmKinds.filter(kind => arms[kind]), null];

	return choices[(choices.indexOf(held) + 1) % choices.length];
}

export interface Blow<T> {
	/** Names for the sounds, see street/sounds.js */
	sounds: string[];
	hit: T | null;
	/** How far off it is heard, metres */
	noise: number;
}

/**
 * Swings at whatever stands in front. null when nothing was swung: no breath, or the arms are not back yet.
 * What the blow does to the one it reaches is up to the caller (`strikeDead`).
 * @param me place in map units, `yaw` as the walking camera has it (0 looks towards +x, a quarter turn towards +z)
 * @param scale map units per metre
 */
export function swing<T extends Target>(
	fighter: Fighter, held: Held, me: {x: number; z: number; yaw: number}, targets: T[], scale: number
): Blow<T> | null {
	const blow = getBlow(held);

	if (!fighter.swing(blow)) {
		return null;
	}

	const near = targets.map(target => ({dead: true, x: target.x / scale, y: 0, z: target.z / scale, target}));
	// the street's compass: 0 looks towards -z, turning left
	const yaw = Math.atan2(-Math.cos(me.yaw), -Math.sin(me.yaw));
	const found = reached({x: me.x / scale, y: 0, z: me.z / scale, yaw}, near, undefined, blow);
	const hit: T = found?.target ?? null;

	return {sounds: blowSounds(held && ArmLabels[held], false, hit), hit, noise: blow.noise};
}
