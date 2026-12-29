// One blow on the map (#37). The numbers of a fight are those of `/street/` (street/melee.js): here only the map's
// units and compass are turned into its own.

import {createFighter, reached, BLOW, WEAPONS} from "../../street/melee";
import {blowSounds} from "../../street/sounds";
import {ArmKind, ArmKinds, ArmLabels, Arms} from "./arms";
import {GunKind, GunKinds, MaxRounds, Rounds} from "./guns";
import {Tuning} from "./tuning";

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

/** Has sights to look along (#567): their place is in world/hands/heldWeapon.ts */
export const canAimWith = (held: Held): boolean => held === 'smg' || held === 'mg3';

/** Goes on firing while the trigger is held */
export const isAutomatic = (held: Held): boolean => held === 'smg' || held === 'mg3';

/** A belt takes longer to lay in than a magazine to push in (#842) */
export const getReloadSeconds = (held: Held): number => (
	held === 'mg3' ? Tuning.game.mg3ReloadSeconds : Tuning.game.reloadSeconds
);

export const getHeldLabel = (held: Held, rounds: Rounds = {}, isReloading: boolean = false): string => (
	held ? `${ArmLabels[held]}${isGun(held) ? isReloading ? ' 換彈中' : ` ${rounds[held] ?? 0} 發` : ''}` : '空手'
);

/** A magazine being changed (#550): nothing can be shot meanwhile */
export interface Reload {
	gun: GunKind;
	/** Seconds left */
	left: number;
}

/** null when there is nothing to change: no gun in the hands, or a full one */
export function startReload(held: Held, rounds: Rounds): Reload | null {
	return isGun(held) && (rounds[held] ?? 0) < MaxRounds[held] ? {gun: held, left: getReloadSeconds(held)} : null;
}

/** What is left of it: null once the magazine is in, or when the gun was put away, which gives nothing */
export function stepReload(reload: Reload, held: Held, rounds: Rounds, seconds: number): Reload | null {
	if (reload.gun !== held) {
		return null;
	}

	reload.left -= seconds;

	if (reload.left > 0) {
		return reload;
	}

	rounds[reload.gun] = MaxRounds[reload.gun];

	return null;
}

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

/** What one round goes through on its way, the nearest first: a row of them falls together (#571) */
export function shootThrough<T extends Target>(
	me: {x: number; z: number}, targets: T[], reach: number, most: number, isHit: (target: T) => boolean
): T[] {
	const away = (target: T): number => Math.hypot(target.x - me.x, target.z - me.z);
	const hits: T[] = [];

	for (const target of targets.filter(one => away(one) <= reach).sort((a, b) => away(a) - away(b))) {
		if (hits.length < most && isHit(target)) {
			hits.push(target);
		}
	}

	return hits;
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
