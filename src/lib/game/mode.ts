// The ways to play, chosen on the home page (#532), and where each begins. The places are picked by hand, not
// worked out: nothing moves them out of a house or off the stairs of a station.

import {SceneryStart} from "../scenery/start";
import {FreewayRules} from "./freeway";

export type GameMode = 'zombie' | 'infect' | 'race' | 'relax' | 'guess' | 'freeway';

// yaw: which way a new one looks, in degrees as in the address (0 without one)
export const StartPlaces: Record<GameMode, {lat: number; lon: number; yaw?: number}> = {
	// on the quay of 南寮漁港 at 綠島, looking along it over the water (owner 2026-12-28, #655)
	zombie: {lat: 22.66045, lon: 121.47445, yaw: 190},
	// the first of the dead (#728): the same place, and it moves along with it
	get infect() {
		return StartPlaces.zombie;
	},
	// only where the map waits: every question of 「猜地點」 goes somewhere else (#1100)
	get guess() {
		return StartPlaces.zombie;
	},
	// 國道 1 號 south of 幼獅 (#1566): the way itself is "freeway" of config.json
	get freeway() {
		return {lat: FreewayRules.from[0], lon: FreewayRules.from[1]};
	},
	// 台7乙 at 三民, 復興 (owner 2026-12-27); the car is put on the nearest road
	race: {lat: 24.83440, lon: 121.33000},
	// 綠島 (#1236); 雲蓮島 is on the map of this mode all the same
	relax: SceneryStart
};

/**
 * Whether somebody begins through their own eyes, or from behind the shoulder; V changes it from then on. Every way into a
 * game asks here (#1403). `isByAddress`: a place in the address (`#lat,lon,…`). One without a mode counts as the zombie game
 * and is a look at the map from behind the shoulder
 */
export const beginsInOwnEyes = (mode: GameMode, isByAddress: boolean): boolean =>
	mode === 'relax' || mode === 'guess' || mode === 'zombie' && !isByAddress;

const UsualSpawn = {...StartPlaces.zombie};

/**
 * "spawn" of src/resources/config.json moves where the zombie game begins (#666). All three numbers, and in or around
 * Taiwan, or the place above stays. The object is changed in place: whoever was already given it sees the new one.
 */
export function applySpawn(raw?: unknown): void {
	const {lat, lon, yaw} = (raw ?? {}) as Partial<Record<'lat' | 'lon' | 'yaw', unknown>>;
	const within = (value: unknown, min: number, max: number): boolean =>
		typeof value === 'number' && value >= min && value <= max;
	const usable = within(lat, 20, 27) && within(lon, 116, 123) && within(yaw, 0, 360);

	Object.assign(StartPlaces.zombie, usable ? {lat, lon, yaw} : UsualSpawn);
}

/**
 * The way into the survival game (「打殭屍」) on the home page (#775, #792). "survival" of config.json: `hidden` none,
 * `trial` a small button marked 開發中 with a warning the first time, `full` an ordinary one. Its saves are kept
 * whatever is set
 */
export type Survival = 'hidden' | 'trial' | 'full';

let survival: Survival = 'hidden';
const survivalListeners: Set<(value: Survival) => void> = new Set();

/** Anything but the three words, or nothing yet, is `hidden` */
export function applySurvival(raw?: unknown): void {
	survival = raw === 'trial' || raw === 'full' ? raw : 'hidden';

	for (const listener of survivalListeners) {
		listener(survival);
	}
}

/** Told at once and again when config.json has come */
export function listenSurvival(listener: (value: Survival) => void): () => void {
	survivalListeners.add(listener);
	listener(survival);

	return () => {
		survivalListeners.delete(listener);
	};
}

/** What stands under 「放鬆」 on the home page (#1031): `scenery.tag` of config.json, nothing without one */
let sceneryTag = '';
const sceneryListeners: Set<(tag: string) => void> = new Set();

export function applyScenery(raw?: unknown): void {
	const tag = (raw as {tag?: unknown} | null)?.tag;

	sceneryTag = typeof tag === 'string' ? tag.trim() : '';

	for (const listener of sceneryListeners) {
		listener(sceneryTag);
	}
}

/** Told at once and again when config.json has come */
export function listenSceneryTag(listener: (tag: string) => void): () => void {
	sceneryListeners.add(listener);
	listener(sceneryTag);

	return () => {
		sceneryListeners.delete(listener);
	};
}

/** `?survival` in the address brings it in full, whatever is set */
export const survivalEntry = (search: string, set: Survival = survival): Survival =>
	new URLSearchParams(search).has('survival') ? 'full' : set;

/** Only the zombie game has dead, wounds, weapons and a save */
export const hasDead = (mode: GameMode): boolean => mode === 'zombie';
