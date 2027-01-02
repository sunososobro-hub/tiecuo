// 「跑山計分」 (#1442): from a start to a finish along the road on a motorcycle, and marks off for what was done wrong. What counts as one
// and how one comes along is partmoor's `course`; here are this game's roads, numbers and words. `run` of src/resources/config.json
import type {HelpLevel} from './rideHelp';

export interface Spot {lat: number; lon: number}

export interface RunCourse {
	from: Spot;
	to: Spot;
	/** Only of those the config has */
	id?: string;
	name?: string;
}

/** What marks are taken off for, in the order the result has them */
export const FaultNames = {line: '跨越雙黃線', off: '騎出路面', bump: '擦撞', fall: '摔車'} as const;
export type Fault = keyof typeof FaultNames;

const Usual = {
	/** Seconds counted down */
	count: 3,
	full: 100,
	/** `once`: each time, `each`: for every second it goes on, `rest`: seconds without it until the next one is another, `after`: seconds it takes to count */
	faults: {
		line: {once: 5, each: 2, rest: 0.4, after: 0},
		off: {once: 3, each: 0, rest: 0.6, after: 0.2},
		bump: {once: 10, each: 0, rest: 1.5, after: 0},
		fall: {once: 15, each: 0, rest: 2, after: 0}
	} as Record<Fault, {once: number; each: number; rest: number; after: number}>,
	/** Metres beside the edge of the road that still are on the way, and that are not yet off the road */
	beside: 8,
	offBy: 0.5,
	/** How long a way may be in a straight line, and the least along the road, metres */
	least: 300,
	most: 8000,
	/** The next road may be this far from a place that was pointed at, metres */
	reach: 150,
	courses: [{id: 'tai7yi', name: '台 7 乙', from: {lat: 24.84278, lon: 121.33326}, to: {lat: 24.857234, lon: 121.359251}}] as RunCourse[]
};

export const RunRules: typeof Usual = structure();

function structure(): typeof Usual {
	return JSON.parse(JSON.stringify(Usual));
}

const isNumber = (value: unknown, most: number = 100000): value is number => typeof value === 'number' && value >= 0 && value <= most;

/** A place in or around Taiwan, or null */
export function readSpot(raw: unknown): Spot | null {
	const [lat, lon] = Array.isArray(raw) ? raw.map(Number) : [(raw as Spot)?.lat, (raw as Spot)?.lon];

	return lat > 20 && lat < 27 && lon > 116 && lon < 123 ? {lat, lon} : null;
}

/** "run" of config.json. What makes no sense stays as it is */
export function applyRun(raw?: unknown): void {
	const given = (raw ?? {}) as Record<string, any>;

	Object.assign(RunRules, structure());

	for (const name of ['count', 'full', 'beside', 'offBy', 'least', 'most', 'reach'] as const) {
		if (isNumber(given[name])) {
			RunRules[name] = given[name];
		}
	}

	for (const name of Object.keys(FaultNames) as Fault[]) {
		for (const [key, value] of Object.entries(given.faults?.[name] ?? {})) {
			if (key in RunRules.faults[name] && isNumber(value, 1000)) {
				Object.assign(RunRules.faults[name], {[key]: value});
			}
		}
	}

	const courses = Array.isArray(given.courses) ? given.courses.flatMap(({id, name, from, to}: Record<string, unknown>): RunCourse[] => {
		const [a, b] = [readSpot(from), readSpot(to)];

		return a && b && id && name ? [{id: String(id), name: String(name), from: a, to: b}] : [];
	}) : [];

	if (courses.length > 0) {
		RunRules.courses = courses;
	}
}

/** `&run=lat,lon,lat,lon` of the address: a way somebody chose. Null without one */
export function askedCourse(search: string): RunCourse | null {
	const numbers = (new URLSearchParams(search).get('run') ?? '').split(',');
	const [from, to] = [readSpot(numbers.slice(0, 2)), readSpot(numbers.slice(2, 4))];

	return from && to ? {from, to} : null;
}

const write = ({lat, lon}: Spot): string => `${lat.toFixed(5)},${lon.toFixed(5)}`;

/** The address that leads to this way again */
export const courseSearch = (course: RunCourse): string => course.id ? '?mode=race' : `?mode=race&run=${write(course.from)},${write(course.to)}`;

/** `?mode=race` in the address: straight to it, past the home page */
export const wantsRun = (search: string): boolean => new URLSearchParams(search).get('mode') === 'race';

/** Where it begins for this address */
export const getRunStart = (search: string): Spot => (askedCourse(search) ?? RunRules.courses[0]).from;

/** What the best one is kept under: every way and every help in the bends on its own */
export const getBestKey = (course: RunCourse, level: HelpLevel): string => `${course.id ?? `${write(course.from)},${write(course.to)}`} ${level}`;

/** 「4:07.3」 */
export function toClock(seconds: number): string {
	const tenths = Math.floor(seconds * 10);

	return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}

/** 「還有 3.2 公里」, 「還有 420 公尺」 */
export const toWay = (metres: number): string => metres >= 1000 ? `${(metres / 1000).toFixed(1)} 公里` : `${Math.round(metres / 10) * 10} 公尺`;

const Key = 'tiecuo-runs';
/** So many ways are remembered; the ones not ridden for longest go */
const Most = 60;

export interface Best {score: number; seconds: number}

function readAll(storage: Pick<Storage, 'getItem'>): [string, Best][] {
	try {
		const kept: unknown = JSON.parse(storage.getItem(Key));

		return Array.isArray(kept) ? kept.filter(([key, best]) => typeof key === 'string' && isNumber(best?.score) && isNumber(best?.seconds, 1e7)) : [];
	} catch (e) {
		return [];
	}
}

export const readBest = (storage: Pick<Storage, 'getItem'>, key: string): Best | null => readAll(storage).find(([one]) => one === key)?.[1] ?? null;

/** Kept in this browser only */
export function keepBest(storage: Pick<Storage, 'getItem' | 'setItem'>, key: string, {score, seconds}: Best): void {
	try {
		storage.setItem(Key, JSON.stringify([...readAll(storage).filter(([one]) => one !== key), [key, {score, seconds}]].slice(-Most)));
	} catch (e) {
		// storage is full or not allowed: it is gone with the page
	}
}
