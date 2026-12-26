// One blow on the map (#37). The numbers of a fight are those of `/street/` (street/melee.js): here only the map's
// units and compass are turned into its own.

import {createFighter, reached, BLOW, WEAPONS} from "../../street/melee";
import {blowSounds} from "../../street/sounds";
import {ArmKind, ArmKinds, ArmLabels, Arms} from "./arms";
import {GunKind, GunKinds, Rounds} from "./guns";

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

export const isGun = (held: Held): held is GunKind => (GunKinds as readonly string[]).includes(held);

export const getHeldLabel = (held: Held, rounds: Rounds = {}): string => (
	held ? `${ArmLabels[held]}${isGun(held) ? ` ${rounds[held] ?? 0} 發` : ''}` : '空手'
);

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
	/** The trigger was pulled and nothing came */
	isEmpty?: boolean;
}

const nothingBetween = (): boolean => true;

/**
 * Swings at whatever stands in front. null when nothing was swung: no breath, or the arms are not back yet.
 * What the blow does to the one it reaches is up to the caller (`strikeDead`).
 * @param me place in map units, `yaw` as the walking camera has it (0 looks towards +x, a quarter turn towards +z)
 * @param scale map units per metre
 * @param rounds what is in the pocket: a shot takes one out
 * @param isClear whether nothing stands between the hand and that one, and it is aimed at
 */
export function swing<T extends Target>(
	fighter: Fighter, held: Held, me: {x: number; z: number; yaw: number}, targets: T[], scale: number,
	rounds: Rounds = {}, isClear: (target: T) => boolean = nothingBetween
): Blow<T> | null {
	const blow = getBlow(held);

	if (isGun(held) && !rounds[held]) {
		return {sounds: ['empty'], hit: null, noise: 0, isEmpty: true};
	}

	if (!fighter.swing(blow)) {
		return null;
	}

	if (isGun(held)) {
		rounds[held]--;
	}

	const near = targets.map(target => ({dead: true, x: target.x / scale, y: 0, z: target.z / scale, target}));
	// the street's compass: 0 looks towards -z, turning left
	const yaw = Math.atan2(-Math.cos(me.yaw), -Math.sin(me.yaw));
	const canReach = (one: {target: T}): boolean => isClear(one.target);
	const found = reached({x: me.x / scale, y: 0, z: me.z / scale, yaw}, near, canReach as () => boolean, blow);
	const hit: T = found?.target ?? null;

	return {sounds: blowSounds(held && ArmLabels[held], isGun(held), hit), hit, noise: blow.noise};
}
