// The two-player round (#890): one is the zombie, one the survivor. Pure rules, no network and no drawing. Whoever is hurt
// decides about it: the survivor counts the bites, the zombie the shots, and the clock of the room is the same for both.

import {readPlan, Spell} from './weather';

export type Role = 'zombie' | 'survivor';

/** "duel" of config.json. `on: false` takes the entry off the home page and nothing connects */
export interface DuelSetting {
	on: boolean;
	/** The room server (tools/duel) */
	url: string;
	/** How long the survivor has to hold out, and how long nobody can be bitten at first */
	seconds: number;
	headStart: number;
	/** How far from the survivor the zombie starts, metres */
	apart: number;
	/** Seconds after a bite in which no other one counts: time to get away */
	biteRest: number;
	/** Bites that end it, shots the zombie takes, and how many a hit in the head counts for */
	bites: number;
	shots: number;
	head: number;
	/** How fast the zombie goes compared with a running survivor, and while it is being shot */
	pace: number;
	shotPace: number;
}

export const DuelDefaults: DuelSetting = {
	on: false, url: '', seconds: 300, headStart: 15, apart: 60, biteRest: 5, bites: 3, shots: 80, head: 3, pace: 1.25, shotPace: 0.75
};
export const Duel: DuelSetting = {...DuelDefaults};

const Limits: Record<Exclude<keyof DuelSetting, 'on' | 'url'>, [number, number]> = {
	seconds: [30, 900], headStart: [0, 120], apart: [10, 200], biteRest: [1, 30], bites: [1, 20], shots: [1, 1000], head: [1, 50], pace: [0.2, 2], shotPace: [0.1, 2]
};
const listeners: Set<(isOn: boolean) => void> = new Set();

/** Anything missing or out of range stays as it was made; without an address of our own kind it is off */
export function applyDuel(raw?: unknown): void {
	const given = (raw ?? {}) as Record<string, unknown>;
	Object.assign(Duel, DuelDefaults);

	for (const [name, [min, max]] of Object.entries(Limits)) {
		const value = given[name];

		if (typeof value === 'number' && value >= min && value <= max) {
			Object.assign(Duel, {[name]: value});
		}
	}

	Duel.url = typeof given.url === 'string' && /^(https:\/\/|http:\/\/localhost[:/])/.test(given.url) ? given.url : '';
	Duel.on = given.on === true && Duel.url !== '';

	for (const listener of listeners) {
		listener(Duel.on);
	}
}

/** Told at once and again when config.json has come */
export function listenDuel(listener: (isOn: boolean) => void): () => void {
	listeners.add(listener);
	listener(Duel.on);

	return () => {
		listeners.delete(listener);
	};
}

export const otherRole = (role: Role): Role => role === 'zombie' ? 'survivor' : 'zombie';

export interface Round {
	role: Role;
	/** On the clock of the room, ms; null until both stand in the street */
	startsAt: number | null;
	bites: number;
	shots: number;
	bittenAt: number;
	winner: Role | null;
}

export const createRound = (role: Role): Round => ({role, startsAt: null, bites: 0, shots: 0, bittenAt: -Infinity, winner: null});

/** Teeth and bullets count from here on */
export const isOpen = (round: Round, now: number): boolean =>
	round.winner === null && round.startsAt !== null && now >= round.startsAt + Duel.headStart * 1000;

/** ms the survivor still has to hold out */
export const timeLeft = (round: Round, now: number): number =>
	round.startsAt === null ? Duel.seconds * 1000 : Math.max(0, round.startsAt + (Duel.headStart + Duel.seconds) * 1000 - now);

/** Where the zombie was seen when its teeth are said to have met: more than this cannot be the delay of the line, metres */
const BiteFar = 6;

/** On the survivor's side. False when it cannot have been */
export function takeBite(round: Round, now: number, far: number): boolean {
	if (!isOpen(round, now) || now - round.bittenAt < Duel.biteRest * 1000 || !(far <= BiteFar)) {
		return false;
	}

	round.bittenAt = now;
	round.bites++;

	if (round.bites >= Duel.bites) {
		round.winner = 'zombie';
	}

	return true;
}

/** On the zombie's side: so many hits at once, some of them in the head */
export function takeShots(round: Round, now: number, body: number, head: number): boolean {
	const count = (value: number): number => Number.isFinite(value) ? Math.min(20, Math.max(0, Math.floor(value))) : 0;
	const hurt = count(body) + count(head) * Duel.head;

	if (!isOpen(round, now) || hurt === 0) {
		return false;
	}

	round.shots += hurt;

	if (round.shots >= Duel.shots) {
		round.winner = 'survivor';
	}

	return true;
}

/** The time is up: held out */
export function passRound(round: Round, now: number): void {
	if (round.winner === null && round.startsAt !== null && timeLeft(round, now) === 0) {
		round.winner = 'survivor';
	}
}

/** What the other may have missed while the line was down, on either side: told again, and twice does no harm (#960) */
export function retell(round: Round): Message[] {
	const told: Message[] = [];

	if (round.role === 'survivor' && round.bites > 0) {
		told.push(['bitten', round.bites]);
	}

	if (round.role === 'zombie' && round.shots > 0) {
		told.push(['hurt', round.shots]);
	}

	if (round.winner) {
		told.push(['won', round.winner]);
	}

	return told;
}

/** Why the game goes on alone when the line closed in the middle of a round */
export const describeDropped = (why: string): string =>
	why === 'none' || why === 'shut' ? '離開太久，房間已經收掉了' : describeClosed(why);

/** Within this the other's steps are worth sending as they are taken, metres */
export const NearEnough = 120;

/** What goes over the line: short, and never trusted */
export type Message =
	// the host says who he is, the guest nods, each says when it stands in the street, the host starts the clock and the weather
	['role', Role, number] | ['yes'] | ['there'] | ['go', number, Spell[]] |
	// x, z in metres from the start, the look, the speed, the height of the feet over the ground
	['at', number, number, number, number, number, number] |
	['bite'] | ['bitten', number] | ['shot', number, number] | ['hurt', number] | ['won', Role];

/** Both must play by the same rules: goes up with every change to them or to the messages */
export const DuelVersion = 3;

const isRole = (value: unknown): value is Role => value === 'zombie' || value === 'survivor';
const areNumbers = (values: unknown[], count: number): boolean =>
	values.length === count && values.every(value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e14);

export function readMessage(raw: unknown): Message | null {
	if (!Array.isArray(raw)) {
		return null;
	}

	const [kind, ...rest] = raw;
	const isGood = kind === 'role' ? isRole(rest[0]) && areNumbers(rest.slice(1), 1) :
		kind === 'won' ? rest.length === 1 && isRole(rest[0]) :
			kind === 'yes' || kind === 'there' || kind === 'bite' ? rest.length === 0 :
				kind === 'go' ? areNumbers(rest.slice(0, 1), 1) && rest.length === 2 && readPlan(rest[1]) !== null :
				kind === 'bitten' || kind === 'hurt' ? areNumbers(rest, 1) :
					kind === 'shot' ? areNumbers(rest, 2) : kind === 'at' && areNumbers(rest, 6);

	return isGood ? raw as Message : null;
}

/** What is said when it does not work out; the game alone is always there */
export const describeClosed = (why: string): string => ({
	none: '找不到這間房，可能已經關了', full: '這間房已經滿了', shut: '這間房已經開打了', taken: '房號剛好被用走了，再開一次',
	old: '遊戲有新版，重新整理再試', version: '你們兩個的版本不一樣，都重新整理再試', busy: '連線的名額滿了：房間太多的話晚點再試，今天的用完了要等台灣時間早上 8 點恢復',
	idle: '太久沒動靜，房間關了', flood: '連線出了問題，已經斷開', moved: '你在別的分頁開了這間房', lost: '連不上'
} as Record<string, string>)[why] ?? '連線斷了';
