// How old ground looks from place to place (#1395): one color for all concrete in "materials" of config.json, times what the place makes of it, times what a
// line for a part of Taiwan says. The numbers are `tones` in src/resources/config.json; docs/tuning.md says which line changes what
import * as all from "~/resources/config.json";
import MathUtils from "~/lib/math/MathUtils";

/** Kinds of ground with a tone of their own. Another one is added here, and read where that ground is drawn: `GroundTones.read` */
export const ToneKinds = ['concrete'] as const;
export type ToneKind = typeof ToneKinds[number];

/** Multipliers, 1 as it is. warm: -1 is bluer, 1 redder */
export interface Tone {
	light: number;
	warm: number;
	damp: number;
}

export type ToneRegion = {
	name: string;
	/** Circles: latitude, longitude, kilometres. Left out: everywhere */
	places?: [lat: number, lon: number, reach: number][];
	/** Kilometres outside of them until nothing of it is left */
	fade?: number;
} & Partial<Record<ToneKind, Partial<Tone>>>;

interface Limits {
	on: boolean;
	strength: number;
	least: number;
	most: number;
}

interface WallTone {
	/** 0 to 1, in the usual rain and away from the sea */
	damp: number;
	/** 0 to 1: how much is seen of it. 0 leaves it out of the shader */
	strength: number;
	/** Times the color of a clean one: what makes it dark is the damp now, and no longer that color alone */
	light: number;
}

export interface ToneSettings {
	/** All of it. Without it the shaders are what they were before */
	on: boolean;
	/** partmoor's `concreteWall` with `damp`: dark and olive out of the sun and near the water. sunSide: where the sun mostly stands, x to the north and z to the east */
	walls: {on: boolean; sunSide: [number, number]} & Record<'sea' | 'quay' | 'retaining' | 'ditch', WallTone>;
	/** How damp a place is by the rain of a year: (rain / usual) ^ strength. usual: millimetres */
	rain: Limits & {usual: number};
	/** So much damper right at the sea. reach: metres to where that ends */
	shore: {on: boolean; add: number; reach: number};
	/** How light the ground of this very harbour is, by satellite. strength 1: all of the difference */
	seen: Limits;
	regions: ToneRegion[];
}

const Plain: ToneSettings = {
	on: false,
	walls: {
		on: true, sunSide: [-1, 0], 
		sea: {damp: 0.8, strength: 1, light: 1.25}, quay: {damp: 0.8, strength: 1, light: 1.1},
		retaining: {damp: 0.7, strength: 1, light: 1.1}, ditch: {damp: 0.8, strength: 0.5, light: 1}
	},
	rain: {on: true, usual: 2000, strength: 0.5, least: 0.8, most: 1.15},
	shore: {on: true, add: 0.15, reach: 600},
	seen: {on: true, strength: 0.8, least: 0.82, most: 1.1},
	regions: []
};

/** What is left out is as in `Plain` */
export function readTones(given: any): ToneSettings {
	const {walls, rain, shore, seen} = Plain;

	return {
		...Plain, ...given,
		walls: {
			...walls, ...given?.walls,
			...Object.fromEntries((['sea', 'quay', 'retaining', 'ditch'] as const).map(name => [name, {...walls[name], ...given?.walls?.[name]}]))
		},
		rain: {...rain, ...given?.rain}, shore: {...shore, ...given?.shore}, seen: {...seen, ...given?.seen}
	};
}

export const Tones: ToneSettings = readTones((all as unknown as {tones: unknown}).tones);

/** What the map knows of a place: mapmoor's `getYearlyRain` and `getHarbourLight` */
export interface ToneFacts {
	getYearlyRain(lat: number, lon: number): number | null;
	getHarbourLight(lat: number, lon: number): {light: number; weight: number};
}

/** 0 up to `from`, 1 after `to` */
function smoothstep(from: number, to: number, value: number): number {
	const t = MathUtils.clamp((value - from) / (to - from), 0, 1);

	return t * t * (3 - 2 * t);
}

const limit = (value: number, {least, most}: Limits): number => MathUtils.clamp(value, least, most);

/** The line for all of Taiwan and those for parts of it, one times the other. They end little by little */
export function getRegionTone(regions: ToneRegion[], kind: ToneKind, lat: number, lon: number): Tone {
	const tone: Tone = {light: 1, warm: 0, damp: 1};

	for (const {places, fade = 1, [kind]: own} of regions) {
		if (!own) {
			continue;
		}

		const outside = places ? Math.min(...places.map(([placeLat, placeLon, reach]) =>
			Math.hypot(lat - placeLat, (lon - placeLon) * Math.cos(lat * Math.PI / 180)) * 111.32 - reach)) : 0;
		const share = 1 - smoothstep(0, Math.max(fade, 0.1), outside);

		tone.light *= 1 + ((own.light ?? 1) - 1) * share;
		tone.damp *= 1 + ((own.damp ?? 1) - 1) * share;
		tone.warm += (own.warm ?? 0) * share;
	}

	return tone;
}

/** How much damper the rain makes it */
export function getRainDamp({rain}: ToneSettings, facts: ToneFacts, lat: number, lon: number): number {
	const year = rain.on ? facts.getYearlyRain(lat, lon) : null;

	return year === null ? 1 : limit((year / rain.usual) ** rain.strength, rain);
}

/** How much lighter or darker the ground of a harbour is than the usual one. The pictures are in sRGB, what the satellite measures is not */
export function getSeenLight({seen}: ToneSettings, facts: ToneFacts, lat: number, lon: number): number {
	if (!seen.on) {
		return 1;
	}

	const {light, weight} = facts.getHarbourLight(lat, lon);

	return 1 + (limit(light ** (seen.strength / 2.2), seen) - 1) * weight;
}

/** metres to the sea; Infinity where none is known */
export const getShoreDamp = ({shore}: ToneSettings, metres: number): number =>
	shore.on ? 1 + shore.add * (1 - smoothstep(0, Math.max(shore.reach, 1), metres)) : 1;
