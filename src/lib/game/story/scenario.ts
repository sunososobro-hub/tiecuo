// The survival story (#1148) as it stands in src/resources/survival: what its three files may say, and a check that finds
// every mistake in them. docs/survival-story.md says what each number does. Nothing here draws or keeps time.
// 自己寫 劇本設定：partmoor 沒有劇情階段的零件；看得出別款也能用再抽過去

import type {Goods} from "../foraging";
import {findGoalMistakes, Goal} from "./goals";
import {findGuideMistakes, GuideNumbers} from "./guide";
import {findGroveMistakes, GroveNumbers} from "./grove";
import {findKnockMistakes, KnockNumbers} from "./knocks";
import {findPatrolMistakes, PatrolNumbers} from "./patrol";
import {findSleepMistakes, SleepNumbers} from "./sleep";
import {DeadNumbers, findDeadMistakes} from "./streetDead";
import {findSkyMistakes, SkyNumbers} from "./sky";
import {findTownMistakes, TownNumbers} from "./town";
import {findTrunkMistakes, TrunkNumbers} from "./trunk";

/** [least, most] */
type Range = [number, number];

/** What a stage or an event can wait for */
export interface Condition {
	/** So many have turned in all of Taiwan */
	cases?: number;
	/** Such a share believes the news */
	believers?: number;
	/** The order has come down to this */
	orderBelow?: number;
	/** The emptiest shop has only this share left */
	emptyShop?: number;
	/** Only this share of the police still goes out */
	policeBelow?: number;
	/** Days into the story; a day begins at sunrise */
	day?: number;
	/** It gets dark on this day */
	nightOf?: number;
	/** So many days after another event began */
	after?: [string, number];
}

export interface Stage {
	id: string;
	name: string;
	/** Exactly one condition ends it, at the latest on day `latest` */
	until: Condition;
	latest: number;
	/** Where the order (0..100), the shelves and the police (shares) come down to */
	order: number;
	shelves: number;
	police: number;
}

export interface StoryEvent {
	id: string;
	name: string;
	/** The part of #1148 that shows it */
	by: string;
	/** First and last stage it can be seen in */
	from: string;
	to: string;
	/** All of them have to hold for it to begin; without any it begins with its first stage */
	when?: Condition;
	/** Seen only in the dark */
	night?: boolean;
	/** What it takes off the order, once */
	cost?: number;
	/** How often it comes in a day */
	perDay?: number;
}

/** Metres around the house, and out of its front towards the road, in which no tree of the map stands (W7) */
export interface Yard {
	yard: number;
	drive: number;
}

export interface Outbreak {
	start: Spot;
	/** The player's house: the middle of its front, the way that looks (degrees from north, clockwise), and which house it is */
	home: Spot & {facing: number; lot: number} & Yard & {
		/** Where people come from along the road, and the dead: degrees from north, clockwise, as seen from the front (W7) */
		from: number[];
		/** The car at the beginning: metres before the front, and to the right as seen from the road. It looks away from the door (W7) */
		car: {out: number; right: number};
		/** What grows around the yard (W8) */
		trees: GroveNumbers;
		/** On roads within so many metres only this share of the usual traffic drives: nobody has much to do out here (W8) */
		quiet: {reach: number; share: number};
	};
	time: {lightSeconds: number; darkSeconds: number};
	people: number;
	/** Hours */
	incubation: {least: number; mean: number; most: number};
	/** From the fastest to turn to the slowest */
	bites: {where: string; name: string; share: number}[];
	spread: {bitesPerDay: number; killedPerBite: number; fledShare: number};
	news: {convincedPerCase: number; spreadPerDay: number};
	/** How much faster than the average (1) the first shop is bought out, and the last one */
	shops: {buyPerDay: number; busiest: number; calmest: number};
	/** How much of that rush each kind of goods feels: 1 all of it, 0 only what `shelves` says */
	goods: Record<Goods, number>;
	/** Portions of each a shop gives one person in a day while things are rationed */
	ration: Record<Goods, number>;
	/** At most so many people before a shop and vehicles before a filling station */
	queue: {people: number; phonePeople: number; cars: number; phoneCars: number};
	/** Share of the tank at the beginning, how far a full one goes, seconds to fill it, and to wait while others queue */
	fuel: {start: number; tankKm: number; fillSeconds: number; waitSeconds: number};
	/** Those who come to the player's door (W4) */
	knock: KnockNumbers;
	/** The dead in the street by day and by night, and the front door (W5) */
	dead: DeadNumbers;
	/** Shops, water, light and cars as it all goes down (W6) */
	town: TownNumbers;
	/** The weather, day by day */
	weather: SkyNumbers;
	/** The boots of cars, sleeping, and the neighbourhood watch (W8) */
	trunk: TrunkNumbers;
	sleep: SleepNumbers;
	patrol: PatrolNumbers;
	/** The maps and the way to where one wants to go (W9) */
	guide: GuideNumbers;
	order: {fallPerDay: number};
	police: {fallPerDay: number};
	areas: Record<string, {name: string; knowsLate: number}>;
	/** The area whose shops the stages wait for, and the one the player lives in */
	leadArea: string;
	homeArea: string;
}

export interface Spot {
	name: string;
	lat: number;
	lon: number;
}

export interface Scenario {
	outbreak: Outbreak;
	stages: Stage[];
	events: StoryEvent[];
	/** What the player is told to do, and when (W7) */
	goals: Goal[];
}

const Share: Range = [0, 1];
const Days: Range = [0, 30];
const Spots = {lat: [21, 27] as Range, lon: [118, 123] as Range};

const OutbreakRanges: Record<string, Record<string, Range>> = {
	start: Spots,
	home: {...Spots, facing: [0, 360], lot: [1, 1e6], yard: [4, 40], drive: [4, 60]},
	time: {lightSeconds: [60, 7200], darkSeconds: [30, 7200]},
	incubation: {least: [0.25, 240], mean: [0.25, 240], most: [0.25, 240]},
	spread: {bitesPerDay: [0, 50], killedPerBite: Share, fledShare: Share},
	news: {convincedPerCase: [0.0001, 1], spreadPerDay: [0.5, 50]},
	shops: {buyPerDay: [0, 20], busiest: [1, 20], calmest: [1, 20]},
	goods: {water: Share, food: Share, medicine: Share},
	ration: {water: [1, 6], food: [1, 6], medicine: [1, 6]},
	queue: {people: [0, 12], phonePeople: [0, 8], cars: [0, 12], phoneCars: [0, 8]},
	fuel: {start: Share, tankKm: [0.5, 1000], fillSeconds: [0, 120], waitSeconds: [0, 600]},
	order: {fallPerDay: [1, 1000]},
	police: {fallPerDay: [0, 20]}
};
const OutbreakKeys = [...Object.keys(OutbreakRanges), 'knock', 'dead', 'town', 'weather', 'trunk', 'sleep', 'patrol', 'guide', 'people', 'bites', 'areas', 'leadArea', 'homeArea'];

const ConditionRanges: Record<string, Range> = {
	cases: [1, 1e8], believers: Share, orderBelow: [0, 100], emptyShop: Share, policeBelow: Share, day: Days, nightOf: Days
};
/** Those a stage can be made to end by on its latest day */
const StageConditions = ['believers', 'emptyShop', 'policeBelow', 'day', 'nightOf'];
const StageKeys = ['id', 'name', 'until', 'latest', 'order', 'shelves', 'police'];
const EventKeys = ['id', 'name', 'by', 'from', 'to', 'when', 'night', 'cost', 'perDay'];
/** The parts of #1148 that show something */
const Parts = ['W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8'];

const isObject = (value: any): boolean => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: any): any[] => Array.isArray(value) ? value : [];

/** Everything wrong with the three files, a line for each; empty when they are fine */
/** @param goals left out: they are not looked at */
export function findMistakes(outbreak: any, stages: any, events: any, goals?: any): string[] {
	const found: string[] = [];

	const text = (where: string, value: unknown): void => {
		if (typeof value !== 'string' || !value) {
			found.push(`${where}：要是文字`);
		}
	};
	const number = (where: string, value: unknown, [least, most]: Range): void => {
		if (typeof value !== 'number' || !(value >= least && value <= most)) {
			found.push(`${where}：${JSON.stringify(value)} 要在 ${least}～${most}`);
		}
	};
	const keys = (where: string, value: any, known: string[]): void => {
		for (const key of Object.keys(isObject(value) ? value : {})) {
			// `default` is what a bundler adds to a JSON file read as a module
			if (!known.includes(key) && key !== 'default') {
				found.push(`${where}：不認得「${key}」`);
			}
		}
	};
	const unique = (where: string, names: string[]): void => {
		names.filter((name, i) => names.indexOf(name) !== i).forEach(name => found.push(`${where}：「${name}」重複`));
	};

	const eventIds = list(events).map(event => event?.id);
	const stageIds = list(stages).map(stage => stage?.id);

	const condition = (where: string, value: any, allowed: string[]): void => {
		if (!isObject(value) || !Object.keys(value).length) {
			found.push(`${where}：沒寫條件`);

			return;
		}

		for (const [name, limit] of Object.entries<any>(value)) {
			if (!allowed.includes(name)) {
				found.push(`${where}：沒有「${name}」這個條件`);
			} else if (name !== 'after') {
				number(`${where}.${name}`, limit, ConditionRanges[name]);
			} else if (!Array.isArray(limit) || limit.length !== 2) {
				found.push(`${where}.after：要寫 [事件, 天數]`);
			} else {
				if (!eventIds.includes(limit[0])) {
					found.push(`${where}.after：沒有「${limit[0]}」這個事件`);
				}

				number(`${where}.after`, limit[1], Days);
			}
		}
	};

	// outbreak.json
	keys('outbreak', outbreak, OutbreakKeys);

	for (const [part, ranges] of Object.entries(OutbreakRanges)) {
		const named = part === 'start' || part === 'home';
		keys(`outbreak.${part}`, outbreak?.[part], [...Object.keys(ranges), ...named ? ['name'] : [], ...part === 'home' ? ['from', 'car', 'trees', 'quiet'] : []]);
		Object.entries(ranges).forEach(([key, range]) => number(`outbreak.${part}.${key}`, outbreak?.[part]?.[key], range));

		if (named) {
			text(`outbreak.${part}.name`, outbreak?.[part]?.name);
		}
	}

	const ways = list(outbreak?.home?.from);

	// whoever comes walks straight to the front: not through the house
	if (!ways.length || !ways.every(way => typeof way === 'number' && Math.cos((way - outbreak.home.facing) * Math.PI / 180) > 0.05)) {
		found.push('outbreak.home.from：至少一個方位（度），而且都要在大門那一面');
	}

	keys('outbreak.home.car', outbreak?.home?.car, ['out', 'right']);
	number('outbreak.home.car.out', outbreak?.home?.car?.out, [2.5, 30]);
	number('outbreak.home.car.right', outbreak?.home?.car?.right, [-30, 30]);

	found.push(...findGroveMistakes(outbreak?.home?.trees));
	keys('outbreak.home.quiet', outbreak?.home?.quiet, ['reach', 'share']);
	number('outbreak.home.quiet.reach', outbreak?.home?.quiet?.reach, [0, 2000]);
	number('outbreak.home.quiet.share', outbreak?.home?.quiet?.share, Share);

	number('outbreak.people', outbreak?.people, [1000, 1e9]);

	// what the clock of the game can do (tuning.ts: daySeconds, darkShare)
	const {lightSeconds, darkSeconds} = outbreak?.time ?? {};

	if (!(lightSeconds + darkSeconds >= 200 && lightSeconds + darkSeconds <= 7200 && darkSeconds <= 0.65 * (lightSeconds + darkSeconds))) {
		found.push('outbreak.time：一天要 200～7200 秒，晚上最多占 0.65');
	}

	if (outbreak?.shops?.calmest > outbreak?.shops?.busiest) {
		found.push('outbreak.shops：calmest 不能比 busiest 大');
	}

	for (const kind of Object.keys(OutbreakRanges.ration)) {
		if (outbreak?.ration?.[kind] % 1) {
			found.push(`outbreak.ration.${kind}：要是整數`);
		}
	}

	found.push(...findKnockMistakes(outbreak?.knock), ...findDeadMistakes(outbreak?.dead), ...findTownMistakes(outbreak?.town, stageIds),
		...findSkyMistakes(outbreak?.weather), ...findTrunkMistakes(outbreak?.trunk), ...findSleepMistakes(outbreak?.sleep), ...findPatrolMistakes(outbreak?.patrol), ...findGuideMistakes(outbreak?.guide));

	const {least, mean, most} = outbreak?.incubation ?? {};

	if (!(least < mean && mean < most)) {
		found.push('outbreak.incubation：要 least < mean < most');
	}

	const bites = list(outbreak?.bites);
	unique('outbreak.bites', bites.map(bite => bite?.where));
	bites.forEach((bite, i) => {
		keys(`outbreak.bites[${i}]`, bite, ['where', 'name', 'share']);
		text(`outbreak.bites[${i}].where`, bite?.where);
		text(`outbreak.bites[${i}].name`, bite?.name);
		number(`outbreak.bites[${i}].share`, bite?.share, Share);
	});

	if (!(Math.abs(bites.reduce((sum, bite) => sum + bite?.share, 0) - 1) < 1e-6)) {
		found.push('outbreak.bites：share 加起來要是 1');
	}

	const areas = isObject(outbreak?.areas) ? outbreak.areas : {};

	for (const [id, area] of Object.entries<any>(areas)) {
		keys(`outbreak.areas.${id}`, area, ['name', 'knowsLate']);
		text(`outbreak.areas.${id}.name`, area?.name);
		number(`outbreak.areas.${id}.knowsLate`, area?.knowsLate, Days);
	}

	for (const key of ['leadArea', 'homeArea']) {
		if (!Object.keys(areas).includes(outbreak?.[key])) {
			found.push(`outbreak.${key}：沒有「${outbreak?.[key]}」這一區`);
		}
	}

	// stages.json: only ever downhill, and one after the other
	if (!list(stages).length) {
		found.push('stages：一個階段都沒有');
	}

	unique('stages', stageIds);
	list(stages).forEach((stage, i) => {
		const where = `stages.${stage?.id}`;
		const before = stages[i - 1];
		keys(where, stage, StageKeys);
		text(`${where}.id`, stage?.id);
		text(`${where}.name`, stage?.name);
		condition(`${where}.until`, stage?.until, StageConditions);
		number(`${where}.latest`, stage?.latest, Days);
		number(`${where}.order`, stage?.order, [0, 100]);
		number(`${where}.shelves`, stage?.shelves, Share);
		number(`${where}.police`, stage?.police, Share);

		if (Object.keys(stage?.until ?? {}).length > 1) {
			found.push(`${where}.until：只能寫一個條件`);
		}

		if (before && !(stage?.latest > before.latest)) {
			found.push(`${where}.latest：階段順序不對，要比「${before.id}」晚`);
		}

		for (const key of ['order', 'shelves', 'police']) {
			if (before && stage?.[key] > before[key]) {
				found.push(`${where}.${key}：階段順序不對，不能比「${before.id}」高`);
			}
		}
	});

	// events.json
	unique('events', eventIds);
	list(events).forEach(event => {
		const where = `events.${event?.id}`;
		keys(where, event, EventKeys);
		text(`${where}.id`, event?.id);
		text(`${where}.name`, event?.name);

		if (!Parts.includes(event?.by)) {
			found.push(`${where}.by：要是 ${Parts[0]}～${Parts[Parts.length - 1]}`);
		}

		for (const key of ['from', 'to']) {
			if (!stageIds.includes(event?.[key])) {
				found.push(`${where}.${key}：沒有「${event?.[key]}」這個階段`);
			}
		}

		if (stageIds.indexOf(event?.to) < stageIds.indexOf(event?.from)) {
			found.push(`${where}：to 比 from 早`);
		}

		if (event?.when !== undefined) {
			condition(`${where}.when`, event.when, [...Object.keys(ConditionRanges), 'after']);
		}

		if (event?.night !== undefined && typeof event.night !== 'boolean') {
			found.push(`${where}.night：要是 true 或 false`);
		}

		if (event?.cost !== undefined) {
			number(`${where}.cost`, event.cost, [0, 100]);
		}

		if (event?.perDay !== undefined) {
			number(`${where}.perDay`, event.perDay, [0, 100]);
		}

		// one that waits for itself in the end never comes
		const seen = [event?.id];

		for (let next = event; next?.when?.after;) {
			const id: string = next.when.after[0];

			if (id === event.id) {
				found.push(`${where}.when.after：繞一圈等到自己`);
			}

			if (seen.includes(id)) {
				break;
			}

			seen.push(id);
			next = events.find((other: any) => other?.id === id);
		}
	});

	if (goals !== undefined) {
		found.push(...findGoalMistakes(goals, eventIds));
	}

	return found;
}

/** The four files as one, or an error with everything that is wrong */
export function readScenario(outbreak: any, stages: any, events: any, goals: any): Scenario {
	const mistakes = findMistakes(outbreak, stages, events, goals ?? null);

	if (mistakes.length) {
		throw new Error(`survival:\n${mistakes.join('\n')}`);
	}

	return {outbreak, stages, events, goals};
}
