// The dead in the street of the survival story (#1148, W5): how they are by day and by night, what they hear, when one comes and who
// it is, and how long the front door bears them. The same seed gives the same nights. Pure numbers: nothing is drawn or moved here.
// 自己寫 日夜和守門：partmoor 的 horde 只管一群怎麼追人，「哪一晚來幾隻、門撐多久」只有這個劇本用得到
import type {DeadManner} from "../dead";
import {share} from "../ledger";
import type {Stash} from "../stash";
import {Tuning} from "../tuning";
import {getPerson, Guest, Knocks} from "./knocks";
import {getDay, getEvents, getLightShare, Story} from "./progress";
import type {Scenario} from "./scenario";

/** One half of the day. Kilometres an hour, metres */
export interface DeadHours {
	walkKmh: number;
	/** 0: they do not run at all */
	runKmh: number;
	sight: number;
	/** Times how far a noise carries */
	hearing: number;
}

/** `dead` of outbreak.json */
export interface DeadNumbers {
	day: DeadHours;
	night: DeadHours;
	/** How many of them can run, for so many seconds, and walk for so many before they can again */
	rush: {share: number; seconds: number; restSeconds: number};
	/** Metres it is heard, beside the steps, the blows and the lamp of tuning.game. `walls`: what is left of it through the shut house */
	noise: {crouch: number; run: number; car: number; bang: number; walls: number};
	/** Metres from the player at which one comes into the street: never in plain sight */
	comeFrom: {least: number; most: number};
	/** So many in each lot, so many hours apart; at most so many on their feet at once */
	horde: {waves: number[]; everyHours: number; most: number; phoneMost: number};
	/** Seconds the shut front door bears one of them, how many get at it at once, and how much longer it holds for each one inside who leans against it */
	door: {
		holdSeconds: number; atOnce: number; brace: number;
		/** Once it is broken: seconds until one of them that is in the house has spoilt one portion of what is put away downstairs (W8) */
		rummageSeconds: number;
	};
	/** Hours before dark at which one is told */
	warnHours: number;
}

export const toSpeed = (kmh: number): number => kmh / 3.6;

const manners = new WeakMap<DeadNumbers, Record<'day' | 'night', DeadManner>>();

/** What `updateDead` goes by at this hour */
export function getManner(numbers: DeadNumbers, isNight: boolean): DeadManner {
	if (!manners.has(numbers)) {
		const {seconds, restSeconds} = numbers.rush;
		const read = ({walkKmh, runKmh, sight, hearing}: DeadHours): DeadManner => (
			{walk: toSpeed(walkKmh), run: toSpeed(runKmh), runSeconds: seconds, restSeconds, sight, hearing}
		);

		manners.set(numbers, {day: read(numbers.day), night: read(numbers.night)});
	}

	return manners.get(numbers)[isNight ? 'night' : 'day'];
}

/** Metres: whoever stands still is heard so far off, as in the other games */
export const StillNoise = 1.5;
/** Faster than this it is running, metres a second */
const RunFrom = 4;

/** How far off the steps are heard by day, metres */
export function getStepNoise({crouch, run}: DeadNumbers['noise'], speed: number, isCrouching: boolean): number {
	return speed < 0.5 ? StillNoise : isCrouching ? crouch : speed > RunFrom ? run : Tuning.game.walkNoise;
}

/** One of them, as long as it is on its feet. Plain JSON */
export interface Stray {
	id: string;
	/** Who of those at the door it was; the others have a face by their own id */
	guest?: string;
	/** Map units; none until it has found a place to come from */
	x?: number;
	z?: number;
	isDown?: boolean;
}

/** Plain JSON, kept with the game */
export interface StreetKept {
	/** For each night and each lot: how many have come */
	done: Record<string, number>;
	strays: Stray[];
	/** What is left of the front door, 1 is whole; at 0 it is broken */
	door: number;
	isLampOn: boolean;
	/** The last day on which one was told that it gets dark */
	warned: number;
	/** Part of the next portion they are at, and how many they have spoilt since the door gave way (W8) */
	rummaged?: number;
	spoilt?: number;
}

export const createStreet = (): StreetKept => ({done: {}, strays: [], door: 1, isLampOn: true, warned: -1});

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** What was kept; anything in it that makes no sense is left out */
export function readStreet(raw: any): StreetKept {
	const fresh = createStreet();

	return {
		done: Object.fromEntries(Object.entries<any>(raw?.done ?? {}).filter(([, count]) => isCount(count))),
		strays: (Array.isArray(raw?.strays) ? raw.strays : []).filter((one: any) => typeof one?.id === 'string')
			.map(({id, guest, x, z, isDown}: any): Stray => ({
				id, ...(typeof guest === 'string' ? {guest} : {}), ...(Number.isFinite(x) && Number.isFinite(z) ? {x, z} : {}),
				...(isDown === true ? {isDown} : {})
			})),
		door: isCount(raw?.door) ? Math.min(1, raw.door) : fresh.door,
		isLampOn: typeof raw?.isLampOn === 'boolean' ? raw.isLampOn : fresh.isLampOn,
		warned: isCount(raw?.warned) ? raw.warned : fresh.warned,
		...(isCount(raw?.rummaged) ? {rummaged: raw.rummaged} : {}), ...(isCount(raw?.spoilt) ? {spoilt: raw.spoilt} : {})
	};
}

const Strays = 'bittenStrays';
const Horde = 'firstHorde';
export const isOfHorde = ({id}: Stray): boolean => id.startsWith(Horde);

const Hour = 1 / 24;
/** They come in this part of the dark: not with the first star, nor just before sunrise */
const FirstPart = 0.08;
const LastPart = 0.72;

/** How many strays come in one night: `perDay` of its event, a part of one by chance */
function countNight(perDay: number, seed: number, night: number): number {
	return Math.floor(perDay) + (share(`${seed}/${Strays}/${night}/more`) < perDay % 1 ? 1 : 0);
}

/** Those who were not let in, were bitten and have turned since, the one sent away before the one who gave up by himself */
function findBitten(scenario: Scenario, {seed}: Story, {guests}: Knocks, {strays}: StreetKept): {guest: Guest; turned: number}[] {
	return guests
		.filter(({id, state}) => (state === 'sentAway' || state === 'left') && !strays.some(({guest}) => guest === id))
		.map(guest => ({guest, turnsIn: getPerson(scenario, seed, guest.id).turnsIn}))
		.filter(({turnsIn}) => turnsIn !== null)
		.map(({guest, turnsIn}) => ({guest, turned: guest.came + turnsIn * Hour}))
		.sort((a, b) => Number(b.guest.state === 'sentAway') - Number(a.guest.state === 'sentAway') || a.turned - b.turned);
}

/** The day on which the nth stray (from 0) of a night comes into the street */
export function getStrayDue(scenario: Scenario, seed: number, night: number, n: number, count: number): number {
	const light = getLightShare(scenario);
	const part = FirstPart + (LastPart - FirstPart) * (n + share(`${seed}/${Strays}/${night}/${n}/when`)) / count;

	return night + light + part * (1 - light);
}

/** Who has come into the street since the last look: they are put into `kept.strays`, still without a place */
export function passStreet(scenario: Scenario, story: Story, area: string, knocks: Knocks, kept: StreetKept): Stray[] {
	const day = getDay(story);
	const night = Math.floor(day);
	const {begun} = story.areas[area];
	const events = new Map(getEvents(scenario, story, area).map(event => [event.id, event]));
	const come: Stray[] = [];
	const perDay = events.get(Strays)?.perDay ?? 0;
	const nights = `${Strays} ${night}`;

	for (const count = countNight(perDay, story.seed, night); (kept.done[nights] ?? 0) < count;) {
		const n = kept.done[nights] ?? 0;
		// the first is somebody one knows, when there is one who turns before this night is over
		const known = findBitten(scenario, story, knocks, kept)
			.find(({turned}) => turned < night + getLightShare(scenario) + LastPart * (1 - getLightShare(scenario)));
		const due = Math.max(getStrayDue(scenario, story.seed, night, n, count), known?.turned ?? 0);

		if (day < due) {
			break;
		}

		kept.done[nights] = n + 1;
		come.push({id: `${nights} ${n}`, ...(known ? {guest: known.guest.id} : {})});
		// before the next one is looked for
		kept.strays.push(come[come.length - 1]);
	}

	if (events.has(Horde)) {
		const {waves, everyHours} = scenario.outbreak.dead.horde;

		for (let wave = kept.done[Horde] ?? 0; wave < waves.length && day >= begun[Horde] + wave * everyHours * Hour; wave++) {
			const lot = Array.from({length: waves[wave]}, (_, i): Stray => ({id: `${Horde} ${wave} ${i}`}));

			kept.done[Horde] = wave + 1;
			kept.strays.push(...lot);
			come.push(...lot);
		}
	}

	return come;
}

/** Another day was asked for (?debug): nobody is in the street yet, and the lots of earlier hours do not come any more */
export function skipStreet(scenario: Scenario, story: Story, area: string): StreetKept {
	const kept = createStreet();
	const began = story.areas[area].begun[Horde];
	const {waves, everyHours} = scenario.outbreak.dead.horde;

	kept.done[Horde] = began === undefined ? 0 : Math.min(waves.length - 1, Math.floor((getDay(story) - began) / (everyHours * Hour)));

	return kept;
}

/** The way they come from, atan2(dz, dx): each stray has its own, all of a horde the same */
export const getWay = (seed: number, stray: Stray): number => share(`${seed}/${isOfHorde(stray) ? Horde : stray.id}/way`) * Math.PI * 2;

/** At the player's own house they come along the road, as everybody does (W7): one of the directions of `from` in outbreak.json */
export const getWayHome = (seed: number, stray: Stray, from: number[]): number => (
	from[Math.min(from.length - 1, Math.floor(getWay(seed, stray) / (Math.PI * 2) * from.length))] * Math.PI / 180
);

/** One of them has gone down: who was one of those at the door is remembered, or would come again */
export function fellStray(kept: StreetKept, stray: Stray): void {
	stray.isDown = true;
	kept.strays = kept.strays.filter(one => !one.isDown || one.guest);
}

/** How much of the door is gone after `seconds` of so many at it. True when it has just given way */
export function wearDoor({door: {holdSeconds, atOnce, brace}}: DeadNumbers, kept: StreetKept, count: number, helpers: number, seconds: number): boolean {
	if (kept.door <= 0 || count <= 0) {
		return false;
	}

	kept.door = Math.max(0, kept.door - seconds * Math.min(atOnce, count) / (holdSeconds * (1 + brace * helpers)));

	// what is left of a sum of many small steps
	if (kept.door < 1e-9) {
		kept.door = 0;
	}

	return kept.door === 0;
}

/**
 * The door is broken and so many of them are in the house (W8): what is put away downstairs is spoilt one portion after the other, what
 * there is most of first. True when one has just gone
 */
export function rummage({door: {rummageSeconds}}: DeadNumbers, kept: StreetKept, stash: Stash, count: number, seconds: number): boolean {
	if (kept.door > 0 || count <= 0 || stash.meals + stash.water + stash.medicine < 1) {
		return false;
	}

	kept.rummaged = (kept.rummaged ?? 0) + count * seconds / rummageSeconds;
	const [most] = (['meals', 'water', 'medicine'] as const).filter(kind => stash[kind] >= 1).sort((a, b) => stash[b] - stash[a]);

	if (kept.rummaged < 1 || !most) {
		return false;
	}

	kept.rummaged--;
	stash[most]--;
	kept.spoilt = (kept.spoilt ?? 0) + 1;

	return true;
}

/** From this stage on there may be one of them out there in the dark */
export const isStreetUnsafe = ({stages, events}: Scenario, {stage}: Story): boolean => (
	stage >= stages.findIndex(({id}) => id === events.find(event => event.id === Strays)?.from)
);

/** Is it time to say that it gets dark? Once a day, as long as there is something to be afraid of */
export function isDuskNear(scenario: Scenario, story: Story, {warned}: StreetKept): boolean {
	const day = getDay(story);
	const left = Math.floor(day) + getLightShare(scenario) - day;

	return isStreetUnsafe(scenario, story) && warned < Math.floor(day) && left > 0 && left <= scenario.outbreak.dead.warnHours * Hour;
}

/** Everything wrong with `dead` of outbreak.json, a line for each. `walk` and `run` of the player in metres a second: he has to get away */
export function findDeadMistakes(dead: any): string[] {
	const found: string[] = [];
	const Ranges: Record<string, Record<string, [number, number]>> = {
		day: {walkKmh: [0.5, 8], runKmh: [0, 20], sight: [1, 60], hearing: [0, 5]},
		// 估：玩家跑 6.5 m/s，牠們快慢差一成多，超過 20 就跑不掉了
		night: {walkKmh: [0.5, 8], runKmh: [0, 20], sight: [1, 60], hearing: [0, 5]},
		rush: {share: [0, 1], seconds: [0, 30], restSeconds: [0, 60]},
		noise: {crouch: [0, 30], run: [0, 60], car: [0, 60], bang: [0, 60], walls: [0, 1]},
		// those farther than 70 are forgotten (Outbreak.ts)
		comeFrom: {least: [25, 65], most: [25, 65]},
		door: {holdSeconds: [1, 600], atOnce: [1, 20], brace: [0, 10], rummageSeconds: [0.5, 600]}
	};
	const number = (where: string, value: unknown, [least, most]: [number, number]): void => {
		if (typeof value !== 'number' || !(value >= least && value <= most)) {
			found.push(`outbreak.dead.${where}：${JSON.stringify(value)} 要在 ${least}～${most}`);
		}
	};
	const keys = (where: string, value: any, known: string[]): void => {
		Object.keys(value ?? {}).filter(key => !known.includes(key)).forEach(key => found.push(`outbreak.dead${where}：不認得「${key}」`));
	};

	keys('', dead, [...Object.keys(Ranges), 'horde', 'warnHours']);

	for (const [part, ranges] of Object.entries(Ranges)) {
		keys(`.${part}`, dead?.[part], Object.keys(ranges));
		Object.entries(ranges).forEach(([key, range]) => number(`${part}.${key}`, dead?.[part]?.[key], range));
	}

	if (dead?.comeFrom?.least > dead?.comeFrom?.most) {
		found.push('outbreak.dead.comeFrom：least 不能比 most 大');
	}

	const {waves, everyHours, most, phoneMost} = dead?.horde ?? {};
	keys('.horde', dead?.horde, ['waves', 'everyHours', 'most', 'phoneMost']);

	if (!Array.isArray(waves) || !waves.length || waves.length > 12 || !waves.every(count => Number.isInteger(count) && count >= 1 && count <= 20)) {
		found.push('outbreak.dead.horde.waves：要是 1～12 批，每批 1～20 的整數');
	}

	number('horde.everyHours', everyHours, [0.1, 12]);
	number('horde.most', most, [1, 30]);
	number('horde.phoneMost', phoneMost, [1, 20]);
	number('warnHours', dead?.warnHours, [0, 12]);

	return found;
}
