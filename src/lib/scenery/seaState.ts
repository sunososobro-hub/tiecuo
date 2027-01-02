import type {WaveSoundRules} from "~/lib/game/waveSounds";
import type {HardKind} from "~/lib/scenery/hardShore";
import * as config from "~/resources/config.json";

// Which sea there is (#1293): the one that really is there now (world/weather/seaReport.ts), and as long as nothing is known of that
// one of src/resources/config.json: `sea` has the numbers of a few, `state` names the one of the game.
// Winds and swell as a weather report has them: m/s, km, meters, seconds, and the degrees they come from

export interface SeaSettings {
	on: boolean;
	/** Ask for the wind and the waves of today. Not for a game that earns money: docs/weather.md */
	live: boolean;
	state: string;
	/** Meters: no sea is higher than this (its highest third), or nobody could go into it */
	most: number;
	states: Record<string, PartmoorSeaState>;
	surf: SurfSettings;
	offshore: OffshoreSettings;
	spray: SpraySettings;
}

/** Water that flies up where waves strike something hard (#1400), see three/seaSpray.ts. Only where there is surf */
export interface SpraySettings {
	on: boolean;
	/** Meters of open sea before a wall, or no waves get to it */
	openReach: number;
	/** What partmoor's `createSeaSpray` is told */
	look: {amount: number; height: number; gentle: number; far: number};
	/** And of each kind of wall; how much of the light of the sun and of the sky it takes, and how much less yellow the first is, 0 to 1 */
	kinds: Record<HardKind, {rough: number; slope?: number; thick?: number}> & {sun: number; sky: number; white: number};
}

/** What makes a high sea look heavy (#1400): foam drawn out along the wind, dark troughs, light in the crests. A calm one stays as it is */
export interface OffshoreSettings {
	on: boolean;
	/** As `SurfSettings.phone` */
	phone: boolean;
	/** 0 to 1: how much old foam there is in a strong wind */
	streaks: number;
	/** What partmoor's `clearWaterNodes` is told: `offshore`, `sea`, `lit`, `shade`, `crestLight` */
	look: Record<string, number | string>;
}

/** The waves that come ashore (#1400), see three/surf.ts */
export interface SurfSettings {
	on: boolean;
	/** On phones too. Not before it was measured on real ones; `?surf=phone` tries it */
	phone: boolean;
	/** Meters from the land and meters of water there, in pairs */
	bed: number[][];
	/** Meters to a quay, a breakwater or a river from which there is no surf, and from which there is all of it */
	calm: [number, number];
	/** Meters behind the water's edge and above the sea, in pairs: where the land is flatter waves run up as if it was not */
	rise: number[][];
	/** Meters behind the water's edge no wave gets past */
	runUp: number;
	/** The same as `bed` before a wall with open sea, and as `bed` and `rise` by rock */
	wallBed: number[][];
	rockBed: number[][];
	rockRise: number[][];
	/** What partmoor's `createSurf` is told */
	look: PartmoorSurfLook;
	/** Which waves are heard */
	sound: WaveSoundRules;
}

export const SeaConfig = (config as unknown as {sea: SeaSettings}).sea;

interface SeaChoice {
	state: PartmoorSeaState;
	/** `state` only until there is a report of the real one */
	isLive: boolean;
	/** The waves a phone has */
	isLight: boolean;
}

/**
 * `?sea=calm` and `?sea=big` ask for another sea, which then stays, `?sea=off` for a flat one, `?sea=big,light` for the waves a phone has.
 * Null: flat
 * @param isDriven a script has the browser. What it measures and takes pictures of must be the same every day: it gets the real sea
 * only with `?sea=live`
 */
export function chooseSea(search: string, {on, live, state, states, most}: SeaSettings, isDriven: boolean = false): SeaChoice | null {
	const asked = new URLSearchParams(search).get('sea')?.split(',') ?? [];

	if (!on || asked.includes('off')) {
		return null;
	}

	const named = asked.find(name => name in states);

	return {
		state: {...states[named ?? state], most}, isLive: live && !named && (!isDriven || asked.includes('live')), isLight: asked.includes('light')
	};
}

/** `?surf=phone`: the surf of a phone, also on a computer, to see what it costs there */
export const asksForSurf = (search: string): boolean => new URLSearchParams(search).get('surf') === 'phone';

/** Whether the sea of this device has the look of `OffshoreSettings` */
export const isOffshoreWanted = (search: string, {offshore: {on, phone}}: SeaSettings, isPhone: boolean): boolean =>
	on && (!isPhone || phone || asksForSurf(search));

/** Whether waves come ashore on a device that could draw them (#1400). `?surf=off` leaves them out */
export function isSurfWanted(search: string, settings: SeaSettings, isPhone: boolean, isDriven: boolean = false): boolean {
	const sea = chooseSea(search, settings, isDriven);

	return settings.surf.on && sea !== null && new URLSearchParams(search).get('surf') !== 'off' &&
		(asksForSurf(search) || !sea.isLight && (!isPhone || settings.surf.phone));
}
