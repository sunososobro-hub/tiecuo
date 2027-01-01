// Who comes to the player's door in the survival story (#1148, W4), what can be told by looking and asking, and what becomes
// of them after each of the three choices. The same seed gives the same people. Pure numbers: nothing is drawn or said here.
// 自己寫 敲門：partmoor 沒有「有人來、選一個、之後有後果」的零件；規則只有這個劇本用得到
import type {Hurt} from "../inspect";
import {share} from "../ledger";
import type {Stash} from "../stash";
import {getBite} from "./outbreak";
import {getDay, getEvents, Story} from "./progress";
import type {Scenario} from "./scenario";

export const GuestKinds = ['bitten', 'cut', 'cold', 'fine'] as const;
export type GuestKind = typeof GuestKinds[number];
export const Signs = ['cough', 'sweat', 'hideArm', 'slip'] as const;
export type Sign = typeof Signs[number];

/** `knock` of outbreak.json */
export interface KnockNumbers {
	/** Somebody comes within this share of the time that belongs to one knock */
	spread: number;
	/** Hours on the clock of the story that one waits at the door */
	waitHours: number;
	/** How many of those who come are of each kind */
	kinds: Record<GuestKind, number>;
	/** How likely each kind is to show each sign: never 0 of all but one, never 1 */
	signs: Record<Sign, Record<GuestKind, number>>;
	/** Hours in the shut room that somebody who is well bears without taking it badly */
	patienceHours: number;
	/** Hours in the house before one of each kind can be of any help */
	restHours: Record<GuestKind, number>;
	/** Of the mornings on which one helps: with so many of them something is brought, and so many portions; else a word where there is some */
	fetchShare: number;
	fetch: number;
	/** Hours after which one hears what became of somebody sent away, and how many of those who were well were bitten out there */
	fateHours: number;
	fateBitten: number;
	/** So many of the neighbours are cold to the player for each one sent away who had nothing */
	coldShare: number;
}

export interface Person {
	kind: GuestKind;
	signs: Sign[];
	/** 0..1: which of the stories, names and voices of words.json */
	draw: number;
	/** Hours after the knock until one who was bitten turns; null for all others */
	turnsIn: number | null;
	/** Which of the two answers does not fit, for one with the sign `slip` */
	slipAt: 0 | 1;
}

/** Waits at the door, found nobody, gave up, was sent away; is in the house, in the shut room; has turned; ran off; is down for good */
export type GuestState = 'waits' | 'missed' | 'left' | 'sentAway' | 'livesHere' | 'shutIn' | 'turned' | 'fled' | 'down';

/** Plain JSON, kept with the game */
export interface Guest {
	id: string;
	state: GuestState;
	/** The day of the knock, and the day the state began */
	came: number;
	since: number;
	/** Questions asked so far */
	asked: number;
	/** Hours in the shut room until now, from earlier times there */
	shutHours?: number;
	/** Turned behind the shut door, and that has not been opened since */
	isShut?: boolean;
	/** What became of somebody sent away has been heard */
	isKnown?: boolean;
	/** The last day on which there was some help */
	helped?: number;
}

/** What has been written about them on the phone */
export interface Note {
	/** A key of `knock.posts` in words.json */
	post: string;
	guest: string;
	day: number;
}

export interface Knocks {
	guests: Guest[];
	/** For each event with knocks: how many of them have been */
	done: Record<string, number>;
	notes: Note[];
}

export type News = 'knocks' | 'missed' | 'left' | 'turned' | 'fled' | 'fetched' | 'tip' | 'fate';

export interface Happened {
	news: News;
	guest: Guest;
	/** Portions brought, for `fetched` */
	goods?: 'meals' | 'water';
}

/** The name in the book of households (names.ts) of one who comes to the door: whoever has the same has the same face and is called the same */
export const getWho = (seed: number, id: string): string => `${seed} ${id}/0`;

const Hour = 1 / 24;
/** Those who help do it from this time on, as a share of the day that begins at sunrise: half past seven */
const Morning = 0.12;

export const createKnocks = (): Knocks => ({guests: [], done: {}, notes: []});

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const States: GuestState[] = ['waits', 'missed', 'left', 'sentAway', 'livesHere', 'shutIn', 'turned', 'fled', 'down'];

/** What was kept; anything in it that makes no sense is left out */
export function readKnocks(raw: any): Knocks {
	const list = (value: any): any[] => Array.isArray(value) ? value : [];
	const guests = list(raw?.guests).filter(one => (
		typeof one?.id === 'string' && States.includes(one.state) && [one.came, one.since, one.asked].every(isCount)
	)).map(({id, state, came, since, asked, shutHours, isShut, isKnown, helped}): Guest => ({
		id, state, came, since, asked,
		...(isCount(shutHours) ? {shutHours} : {}), ...(isShut === true ? {isShut} : {}),
		...(isKnown === true ? {isKnown} : {}), ...(isCount(helped) ? {helped} : {})
	}));

	return {
		guests,
		done: Object.fromEntries(Object.entries<any>(raw?.done ?? {}).filter(([, count]) => isCount(count))),
		notes: list(raw?.notes).filter(one => typeof one?.post === 'string' && typeof one.guest === 'string' && isCount(one.day))
			.map(({post, guest, day}) => ({post, guest, day}))
	};
}

/** Everything about one of them that is settled from the start */
export function getPerson({outbreak}: Scenario, seed: number, id: string): Person {
	const {kinds, signs} = outbreak.knock;
	const draw = (what: string): number => share(`${seed}/${id}/${what}`);
	let left = draw('kind');
	const kind = GuestKinds.find(name => (left -= kinds[name]) < 0) ?? 'fine';

	return {
		kind, signs: Signs.filter(sign => draw(sign) < signs[sign][kind]), draw: draw('who'),
		turnsIn: kind === 'bitten' ? getBite(outbreak, seed, id).hours : null, slipAt: draw('answer') < 0.5 ? 0 : 1
	};
}

/**
 * The arms, as they are drawn and as inspect.ts knows them. Whoever hides them has a sleeve or a bandage over whatever is there; an
 * open cut is to be seen on some of all kinds, so that it is no proof of being well either
 */
export function getArms({kind, signs}: Person, seed: number, id: string): Hurt {
	const draw = (what: string): number => share(`${seed}/${id}/${what}`);
	const place: Pick<Hurt, 'arm' | 'spot'> = {arm: draw('arm') < 0.5 ? 'left' : 'right', spot: Math.floor(draw('spot') * 3) as Hurt['spot']};
	const under = kind === 'bitten' ? 'bite' : kind === 'cut' ? 'cut' : 'none';

	if (signs.includes('hideArm')) {
		return {...place, kind: under, cover: under !== 'none' && draw('cover') < 0.4 ? 'bandage' : 'sleeves'};
	}

	const isOpen = kind === 'cut' || draw('scratch') < (kind === 'bitten' ? 0.3 : 0.12);

	return {...place, kind: isOpen ? 'cut' : 'none', cover: 'open'};
}

/** The day of the story on which the nth knock (from 0) of an event comes */
export function getDue({outbreak}: Scenario, seed: number, event: {id: string; perDay?: number}, begun: number, n: number): number {
	return begun + (n + outbreak.knock.spread * share(`${seed}/${event.id}/${n}/when`)) / event.perDay;
}

const byKnock = (scenario: Scenario): Scenario['events'] => scenario.events.filter(({by, perDay}) => by === 'W4' && perDay > 0);

/** Another day was asked for (?debug): nobody has come so far, and those of the days before do not come any more */
export function skipKnocks(scenario: Scenario, story: Story, area: string): Knocks {
	const knocks = createKnocks();
	const {begun} = story.areas[area];

	for (const event of byKnock(scenario)) {
		let count = 0;

		while (begun[event.id] !== undefined && getDue(scenario, story.seed, event, begun[event.id], count) <= getDay(story)) {
			count++;
		}

		knocks.done[event.id] = count;
	}

	return knocks;
}

const put = (guest: Guest, state: GuestState, day: number): void => {
	guest.state = state;
	guest.since = day;
};

export const getWaiting = ({guests}: Knocks): Guest | null => guests.find(({state}) => state === 'waits') ?? null;
/** Eats at the player's table */
export const isLodger = ({state}: Guest): boolean => state === 'livesHere' || state === 'shutIn';
export const countLodgers = ({guests}: Knocks): number => guests.filter(isLodger).length;
/** Is in the back room, turned or not */
export const isBehindDoor = ({state, isShut}: Guest): boolean => state === 'shutIn' || state === 'turned' && Boolean(isShut);

/** Hours that somebody has been in the shut room */
export const getShutHours = ({state, since, shutHours = 0, isShut}: Guest, day: number): number => (
	shutHours + (state === 'shutIn' || isShut ? (day - since) / Hour : 0)
);

/** Has been in there longer than somebody who is well puts up with */
export const isUpset = ({outbreak}: Scenario, guest: Guest, day: number): boolean => (
	getShutHours(guest, day) > outbreak.knock.patienceHours
);

/** One of those at home could not be of help before this day */
function getRested({outbreak}: Scenario, guest: Guest, kind: GuestKind, day: number): number {
	const {restHours} = outbreak.knock;

	return guest.came + (restHours[kind] + (isUpset({outbreak} as Scenario, guest, day) ? 24 : 0)) * Hour;
}

/**
 * What has happened since the last look, in the order in which it did
 * @param isHome only then somebody at the door is heard
 */
export function passKnocks(scenario: Scenario, story: Story, area: string, knocks: Knocks, isHome: boolean): Happened[] {
	const {knock} = scenario.outbreak;
	const {seed} = story;
	const day = getDay(story);
	const {begun} = story.areas[area];
	const happened: Happened[] = [];
	const tell = (news: News, guest: Guest, at: number, more: Partial<Happened> = {}): void => {
		happened.push({news, guest, ...more});

		if (news === 'missed' || news === 'fled') {
			knocks.notes.push({post: news, guest: guest.id, day: at});
		}
	};
	const giveUp = (): void => {
		const waiting = getWaiting(knocks);

		if (waiting && day >= waiting.since + knock.waitHours * Hour) {
			put(waiting, 'left', waiting.since + knock.waitHours * Hour);
			tell('left', waiting, waiting.since);
		}
	};
	const isOn = new Set(getEvents(scenario, story, area).map(({id}) => id));

	giveUp();

	for (const event of byKnock(scenario)) {
		for (; ;) {
			const count = knocks.done[event.id] ?? 0;

			// one after the other: the next one finds the door free
			if (!isOn.has(event.id) || getWaiting(knocks) || getDue(scenario, seed, event, begun[event.id], count) > day) {
				break;
			}

			const came = getDue(scenario, seed, event, begun[event.id], count);
			// one who had to wait until the door was free, or the end of the night one slept through, comes now
			const at = Math.max(came, day - knock.waitHours * Hour / 2);
			const guest: Guest = {id: `${event.id} ${count}`, state: isHome ? 'waits' : 'missed', came: at, since: at, asked: 0};

			knocks.done[event.id] = count + 1;
			knocks.guests.push(guest);
			tell(isHome ? 'knocks' : 'missed', guest, at);
		}
	}

	for (const guest of knocks.guests) {
		const {kind, turnsIn} = getPerson(scenario, seed, guest.id);
		const turned = turnsIn === null ? Infinity : guest.came + turnsIn * Hour;

		if (isLodger(guest) && day >= turned) {
			guest.isShut = guest.state === 'shutIn';
			guest.shutHours = guest.isShut ? getShutHours({...guest, isShut: false}, turned) : guest.shutHours;
			put(guest, 'turned', turned);
			tell('turned', guest, turned);

			// whoever sits at the same table runs out into the night, and does not come back
			for (const other of guest.isShut ? [] : knocks.guests.filter(({state}) => state === 'livesHere')) {
				put(other, 'fled', turned);
				tell('fled', other, turned);
			}
		}

		// nobody tells of one who has turned before they have
		const known = Math.max(guest.since + knock.fateHours * Hour, kind === 'bitten' ? turned : 0);

		if (guest.state === 'sentAway' && !guest.isKnown && day >= known) {
			const isBitten = share(`${seed}/${guest.id}/fate`) < knock.fateBitten;

			guest.isKnown = true;
			knocks.notes.push({post: kind === 'bitten' ? 'turnedOutside' : isBitten ? 'bittenOutside' : 'takenIn', guest: guest.id, day});
			tell('fate', guest, day);
		}

		const today = Math.floor(day);

		if (guest.state === 'livesHere' && (guest.helped ?? -1) < today && day - today >= Morning &&
			today + Morning >= getRested(scenario, guest, kind, day)) {
			const draw = share(`${seed}/${guest.id}/${today}/help`);

			guest.helped = today;
			tell(...(draw < knock.fetchShare ?
				['fetched', guest, day, {goods: draw < knock.fetchShare / 2 ? 'meals' : 'water'}] : ['tip', guest, day]) as [News, Guest, number]);
		}
	}

	return happened;
}

/** Somebody who is being talked to does not walk off meanwhile */
export function hold(guest: Guest, seconds: number, daySeconds: number): void {
	guest.since += seconds / daySeconds;
}

export type Choice = 'sentAway' | 'livesHere' | 'shutIn';

/** One of the three choices, for somebody at the door */
export function choose(guest: Guest, choice: Choice, day: number): void {
	if (guest.state === 'waits') {
		put(guest, choice, day);
	}
}

/** One of the dead comes near while somebody waits at the door (W5): they do not wait any longer */
export function scareOff(guest: Guest, day: number): void {
	if (guest.state === 'waits') {
		put(guest, 'left', day);
	}
}

/** The dead have come in by the front door (W5): whoever lives there runs, as from one who turns at the table. Who did */
export function fleeHome(knocks: Knocks, day: number): Guest[] {
	const fled = knocks.guests.filter(({state}) => state === 'livesHere');

	for (const guest of fled) {
		put(guest, 'fled', day);
		knocks.notes.push({post: 'fled', guest: guest.id, day});
	}

	return fled;
}

/** The door of the back room is opened: whoever is in there still themselves lives in the house now; one who has turned is out */
export function letOut(guest: Guest, day: number): void {
	if (guest.state === 'shutIn') {
		guest.shutHours = getShutHours(guest, day);
		put(guest, 'livesHere', day);
	} else if (guest.isShut) {
		guest.isShut = false;
	}
}

/** Back into the room, for one who lives in the house */
export function shutIn(guest: Guest, day: number): void {
	if (guest.state === 'livesHere') {
		put(guest, 'shutIn', day);
	}
}

export function bring(stash: Stash, {goods}: Happened, {outbreak}: Scenario): void {
	if (goods) {
		stash[goods] += outbreak.knock.fetch;
	}
}

/** Sent away though there was nothing wrong with them, as far as one has heard: the neighbours do not forget it */
export const countSentAway = (scenario: Scenario, seed: number, {guests}: Knocks): number => guests.filter(guest => (
	guest.state === 'sentAway' && guest.isKnown && getPerson(scenario, seed, guest.id).kind !== 'bitten'
)).length;

/** Is this neighbour one of those who hold it against the player? Always the same ones, and more with everyone sent away */
export const isCold = ({outbreak}: Scenario, sentAway: number, neighbour: string): boolean => (
	share(`${neighbour} remembers`) < sentAway * outbreak.knock.coldShare
);

/** Everything wrong with `knock` of outbreak.json, a line for each */
export function findKnockMistakes(knock: any): string[] {
	const found: string[] = [];
	const number = (where: string, value: unknown, least: number, most: number): void => {
		if (typeof value !== 'number' || !(value >= least && value <= most)) {
			found.push(`outbreak.knock.${where}：${JSON.stringify(value)} 要在 ${least}～${most}`);
		}
	};
	const keys = (where: string, value: any, known: readonly string[]): void => {
		Object.keys(value ?? {}).filter(key => !known.includes(key)).forEach(key => found.push(`outbreak.knock${where}：不認得「${key}」`));
	};

	keys('', knock, [
		'spread', 'waitHours', 'kinds', 'signs', 'patienceHours', 'restHours', 'fetchShare', 'fetch', 'fateHours', 'fateBitten', 'coldShare'
	]);
	number('spread', knock?.spread, 0, 1);
	number('waitHours', knock?.waitHours, 0.25, 12);
	number('patienceHours', knock?.patienceHours, 0, 240);
	number('fetchShare', knock?.fetchShare, 0, 1);
	number('fetch', knock?.fetch, 0, 6);
	number('fateHours', knock?.fateHours, 0.5, 240);
	number('fateBitten', knock?.fateBitten, 0, 1);
	number('coldShare', knock?.coldShare, 0, 1);
	keys('.kinds', knock?.kinds, GuestKinds);
	keys('.restHours', knock?.restHours, GuestKinds);
	keys('.signs', knock?.signs, Signs);

	for (const kind of GuestKinds) {
		number(`kinds.${kind}`, knock?.kinds?.[kind], 0, 1);
		number(`restHours.${kind}`, knock?.restHours?.[kind], 0, 240);
	}

	if (!(Math.abs(GuestKinds.reduce((sum, kind) => sum + knock?.kinds?.[kind], 0) - 1) < 1e-6)) {
		found.push('outbreak.knock.kinds：加起來要是 1');
	}

	for (const sign of Signs) {
		keys(`.signs.${sign}`, knock?.signs?.[sign], GuestKinds);
		// none of them may settle it by itself
		GuestKinds.forEach(kind => number(`signs.${sign}.${kind}`, knock?.signs?.[sign]?.[kind], 0.05, 0.95));
	}

	return found;
}
