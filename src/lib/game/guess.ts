// 「猜地點」(#1100): look about for a few seconds, then point at Taiwan. The rules only: no DOM, no drawing.
// The numbers are "guess" of src/resources/config.json.

import {Counties} from './counties';
import type {Lane, Placed} from './traffic';

export interface GuessRules {
	/** 看點猜點 and its list stand on the home page, under 放鬆模式. `?guess` leads there either way */
	entry: boolean;
	rounds: number;
	/** Standing and looking round, seconds */
	lookSeconds: number;
	/** True: one may walk, for `walkSeconds` */
	canWalk: boolean;
	walkSeconds: number;
	/** This close or closer is 100% */
	fullKm: number;
	/** This far beyond `fullKm` is 50% */
	halfKm: number;
	/** A spot is asked for within this of the middle of a town */
	spreadKm: number;
	/** No two spots of a game closer than this */
	apartKm: number;
}

export const DefaultGuessRules: Readonly<GuessRules> = {
	entry: false, rounds: 5, lookSeconds: 10, canWalk: false, walkSeconds: 60, fullKm: 0.5, halfKm: 10, spreadKm: 3, apartKm: 2
};

export const GuessRules: GuessRules = {...DefaultGuessRules};

/** A number that is missing or not above 0 keeps the usual one (`apartKm` and `fullKm` may be 0) */
export function applyGuess(raw?: unknown): void {
	const given = (raw ?? {}) as Partial<Record<keyof GuessRules, unknown>>;

	for (const key of Object.keys(DefaultGuessRules) as (keyof GuessRules)[]) {
		const value = given[key];
		const usual = DefaultGuessRules[key];
		const least = key === 'apartKm' || key === 'fullKm' ? 0 : Number.MIN_VALUE;
		const usable = typeof usual === 'boolean' ? typeof value === 'boolean' :
			typeof value === 'number' && Number.isFinite(value) && value >= least;

		Object.assign(GuessRules, {[key]: usable ? value : usual});
	}

	GuessRules.rounds = Math.max(1, Math.round(GuessRules.rounds));

	for (const listener of entryListeners) {
		listener(GuessRules.entry);
	}
}

const entryListeners: Set<(isOn: boolean) => void> = new Set();

/** Told at once and again when config.json has come */
export function listenGuessEntry(listener: (isOn: boolean) => void): () => void {
	entryListeners.add(listener);
	listener(GuessRules.entry);

	return () => {
		entryListeners.delete(listener);
	};
}

export interface LatLon {lat: number; lon: number}

export function distanceKm(a: LatLon, b: LatLon): number {
	const rad = Math.PI / 180;
	const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
		Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;

	return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 0 to 100: smooth, 100 up to `fullKm`, 50 at `halfKm` beyond it, about 1 at 100 km */
export function hitRate(km: number, rules: GuessRules = GuessRules): number {
	const beyond = Math.max(0, km - rules.fullKm) / rules.halfKm;

	return 100 / (1 + beyond * beyond);
}

export const totalRate = (rates: readonly number[]): number =>
	rates.length === 0 ? 0 : rates.reduce((sum, rate) => sum + rate, 0) / rates.length;

/**
 * Where to look for the next road: near a town of a county chosen first, so that the small counties and the outer islands
 * come as often as the big cities. None closer than `apartKm` to one already used
 */
export function pickCandidate(used: readonly LatLon[], random: () => number, rules: GuessRules = GuessRules): LatLon {
	const counties = Object.values(Counties);
	const oneOf = <T, >(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
	let spot: LatLon = null;

	// a few hundred tries are far more than 5 rounds need; the last one is taken rather than none
	for (let i = 0; i < 300; i++) {
		const [, lat, lon] = oneOf(oneOf(counties));
		const away = Math.sqrt(random()) * rules.spreadKm / 111;
		const turn = random() * Math.PI * 2;

		spot = {lat: lat + Math.cos(turn) * away, lon: lon + Math.sin(turn) * away / Math.cos(lat * Math.PI / 180)};

		if (used.every(other => distanceKm(other, spot) >= rules.apartKm)) {
			break;
		}
	}

	return spot;
}

/** A place on one of the roads near by, longer stretches more often, looking along it. Decks are left out. Null: no road */
export function pickOnLanes(lanes: readonly Lane[], random: () => number): Placed | null {
	const parts: {from: [number, number]; to: [number, number]; half: number; length: number}[] = [];

	for (const {road: {points, half, isBridge}} of lanes) {
		for (let i = 1; !isBridge && i < points.length; i++) {
			const length = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);

			if (length > 0) {
				parts.push({from: points[i - 1], to: points[i], half, length});
			}
		}
	}

	if (parts.length === 0) {
		return null;
	}

	let left = random() * parts.reduce((sum, part) => sum + part.length, 0);
	const part = parts.find(p => (left -= p.length) <= 0) ?? parts[parts.length - 1];
	const t = random();
	const [dx, dz] = [part.to[0] - part.from[0], part.to[1] - part.from[1]];
	const heading = Math.atan2(dx, dz) + (random() < 0.5 ? 0 : Math.PI);

	// on the right of the road, as in startOnRoad
	return {
		x: part.from[0] + dx * t - Math.cos(heading) * part.half / 2,
		z: part.from[1] + dz * t + Math.sin(heading) * part.half / 2,
		heading
	};
}

/** loading → looking → guessing → shown → loading … → done */
export type GuessStage = 'loading' | 'looking' | 'guessing' | 'shown' | 'done';

export interface GuessRound {answer: LatLon; guess: LatLon; km: number; rate: number}

export interface GuessGame {
	stage: GuessStage;
	/** Of the round being played, once its picture is there */
	answer: LatLon | null;
	/** Seconds of looking that are left */
	left: number;
	pin: LatLon | null;
	rounds: GuessRound[];
}

export const newGuessGame = (): GuessGame => ({stage: 'loading', answer: null, left: 0, pin: null, rounds: []});

/** The picture is there: only now the seconds run */
export const ready = (game: GuessGame, answer: LatLon, rules: GuessRules = GuessRules): GuessGame =>
	game.stage !== 'loading' ? game :
		{...game, stage: 'looking', answer, left: rules.canWalk ? rules.walkSeconds : rules.lookSeconds, pin: null};

export function passTime(game: GuessGame, seconds: number): GuessGame {
	if (game.stage !== 'looking') {
		return game;
	}

	const left = Math.max(0, game.left - seconds);

	return {...game, left, stage: left > 0 ? 'looking' : 'guessing'};
}

export const putPin = (game: GuessGame, pin: LatLon): GuessGame => game.stage === 'guessing' ? {...game, pin} : game;

export function send(game: GuessGame, rules: GuessRules = GuessRules): GuessGame {
	if (game.stage !== 'guessing' || !game.pin) {
		return game;
	}

	const km = distanceKm(game.answer, game.pin);

	return {...game, stage: 'shown', rounds: [...game.rounds, {answer: game.answer, guess: game.pin, km, rate: hitRate(km, rules)}]};
}

export const next = (game: GuessGame, rules: GuessRules = GuessRules): GuessGame =>
	game.stage !== 'shown' ? game :
		{...game, stage: game.rounds.length >= rules.rounds ? 'done' : 'loading', answer: null, pin: null};

/** What the page may show of the place: nothing until the guess is in */
export const revealed = (game: GuessGame): LatLon | null =>
	game.stage === 'shown' || game.stage === 'done' ? game.rounds[game.rounds.length - 1]?.answer ?? null : null;

/** Its own list, apart from the zombie one: the total in tenths of a percent */
export const GuessBoardGame = 'tiecuo-guess';
export const MostGuessScore = 1000;
export const toGuessScore = (rate: number): number => Math.round(Math.max(0, Math.min(100, rate)) * 10);
/** Every question is looked at for its whole time, so no game is over sooner than this */
export const leastGuessSeconds = (rules: GuessRules = DefaultGuessRules): number =>
	rules.rounds * (rules.canWalk ? rules.walkSeconds : rules.lookSeconds);
export const isGuessScore = (score: unknown): boolean =>
	typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= MostGuessScore;
export const describeGuessScore = (score: number): string => `命中率 ${(score / 10).toFixed(1)}%`;

/** For 「複製成績」: no places in it */
export const copyText = (title: string, rounds: readonly GuessRound[]): string =>
	`${title}・猜地點 ${describeGuessScore(toGuessScore(totalRate(rounds.map(r => r.rate))))}\n` +
	rounds.map((r, i) => `第 ${i + 1} 題 ${Math.round(r.rate)}%`).join('\n');
