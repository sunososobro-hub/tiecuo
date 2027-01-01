// What the weather is and when (#1298): "weather" of src/resources/config.json. Rules only; the sums are partmoor's `weatherstate`
// and the one weather of the page is src/app/world/weather/Weather.ts

/** One weather after the other. Seconds 0: it stays */
export type Spell = [kind: string, seconds: number];

/** partmoor's own kinds that can be drawn here; it has `snow` as well, which nobody draws yet */
export const Kinds = ['clear', 'fair', 'cloudy', 'fog', 'drizzle', 'rain', 'storm'] as const;
/** More would be too long for the line between two players */
export const MostSpells = 8;
const LongestSpell = 24 * 3600;

/** The days as they were before there was a weather. No clouds of its own: light.ts has those of the usual day. The wind is that of the puffs of mist */
export const AlwaysClear = {clouds: 0, rain: 0, snow: 0, mist: 1, thunder: 0, windSpeed: 1.931, gust: 1.931, windFrom: 201.25};
/** The wind of a kind blows 10 m up; among houses it is half of that */
export const NearGround = 0.5;

export interface WeatherSetting {
	/** In turn, and from the start again after the last */
	plan: Spell[];
	/** Seconds until a road is two thirds wet in the rain, and two thirds dry after it */
	wets: number;
	dries: number;
	/** How wet a road gets at the most: at 1 all of it is under water, at a good half it stands in the tracks of the wheels */
	wettest: number;
}

export const WeatherDefaults: Readonly<WeatherSetting> = {plan: [['clear', 0]], wets: 40, dries: 300, wettest: 0.7};
export const WeatherRules: WeatherSetting = {...WeatherDefaults};

const Limits = {wets: [1, 3600], dries: [1, 36000], wettest: [0, 1]} as const;
const listeners: Set<() => void> = new Set();

const isKind = (kind: unknown): kind is string => (Kinds as readonly unknown[]).includes(kind);

/** Null for anything that is no plan */
export function readPlan(raw: unknown): Spell[] | null {
	if (!Array.isArray(raw) || raw.length === 0 || raw.length > MostSpells) {
		return null;
	}

	const isPlan = raw.every(spell => Array.isArray(spell) && spell.length === 2 && isKind(spell[0]) &&
		typeof spell[1] === 'number' && spell[1] >= 0 && spell[1] <= LongestSpell && (spell[1] === 0 || spell[1] >= 1));

	return isPlan ? raw.map(([kind, seconds]) => [kind, seconds]) : null;
}

/** `?weather=rain`, or one after the other with their seconds: `?weather=rain:60,clear` */
export function readAskedPlan(search: string): Spell[] | null {
	const asked = new URLSearchParams(search).get('weather');

	return asked === null ? null : readPlan(asked.split(',').map(spell => {
		const [kind, seconds = '0'] = spell.split(':');

		return [kind, Number(seconds)];
	}));
}

/** Anything missing or out of range stays as it was made: a clear sky */
export function applyWeather(raw?: unknown): void {
	const given = (raw ?? {}) as Partial<Record<keyof WeatherSetting, unknown>>;

	Object.assign(WeatherRules, WeatherDefaults, {plan: readPlan(given.plan) ?? WeatherDefaults.plan});

	for (const name of ['wets', 'dries', 'wettest'] as const) {
		const value = given[name];

		if (typeof value === 'number' && value >= Limits[name][0] && value <= Limits[name][1]) {
			WeatherRules[name] = value;
		}
	}

	listeners.forEach(listener => listener());
}

/** Told again when config.json has come */
export function listenWeather(listener: () => void): void {
	listeners.add(listener);
}

/** The changes of a plan that begins at 0, after the first weather: what comes and at which second. They come in order, and for ever if nothing stays */
export function *getChanges(plan: Spell[]): Generator<{kind: string; at: number}, void> {
	let at = 0;

	for (let i = 0; plan[i % plan.length][1] > 0 && plan.length > 1; i++) {
		at += plan[i % plan.length][1];
		yield {kind: plan[(i + 1) % plan.length][0], at};
	}
}
