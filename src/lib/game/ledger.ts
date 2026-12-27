// The book of the outbreak (#5): one page for each cell of about 600 m, in shares of its people. A page is only
// opened when somebody comes there, and is then brought up to date at once, however long it has been: there is no
// limit. Same seed, same day, same page on every device. Every number is 估.
import {nobodyAlive, Tuning} from "./tuning";

/** Degrees, about 600 m each way in Taiwan */
const CellLat = 0.0054;
const CellLon = 0.006;
/** The day the game opens on. It is already some weeks into the outbreak (#431, Tuning.start.day) */
export const FirstDay = 0;
/** What a cell is: around a station, hospital or market; where people live; or out in the country */
export type CellKind = 'hot' | 'home' | 'rural';
/** The day of the outbreak the shares in Tuning.start are meant for */
const SharesDay = 30;
/** 估：一天裡咬傷的幾成變了；找得到的活人快沒了以後，一天幾成殭屍餓倒 */
const Turns = 0.6;
const Starves = 0.03;
const Scarce = 0.05;
/** 估：躲得好好的、咬不到的人，每一格都留得下幾成（不會全滅） */
export const Sheltered = 0.1;
/** Below this nothing happens any more */
const Quiet = 1e-4;
/** 估：一格住幾個人，打倒一隻算掉多少 */
export const CellPeople = 1500;

export interface Page {
	/** The day it was brought up to */
	day: number;
	/** Shares of the people who lived here; the rest are unhurt */
	bitten: number;
	dead: number;
	/** Lain down for good */
	gone: number;
}

export type Ledger = Record<string, Page>;

export const cellKey = (lat: number, lon: number): string => `${Math.floor(lat / CellLat)}/${Math.floor(lon / CellLon)}`;

export const cellCentre = (lat: number, lon: number): {lat: number; lon: number} =>
	({lat: (Math.floor(lat / CellLat) + 0.5) * CellLat, lon: (Math.floor(lon / CellLon) + 0.5) * CellLon});

export const unhurt = ({bitten, dead, gone}: Page): number => Math.max(0, 1 - bitten - dead - gone);

/** 0..1, always the same for the same words */
export function share(text: string): number {
	let hash = 0x811C9DC5;

	for (let i = 0; i < text.length; i++) {
		hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
	}

	return (Math.imul(hash ^ (hash >>> 15), 0x85EBCA6B) >>> 0) / 2 ** 32;
}

function step(page: Page): void {
	const open = Math.max(0, unhurt(page) - Sheltered);
	// the same part of those who can still be caught, week by week
	const bites = open * (1 - (1 - Tuning.start.weeklyRise) ** (1 / 7));
	const turns = Turns * page.bitten;
	const starved = open < Scarce ? Starves * page.dead : 0;

	page.bitten += bites - turns;
	page.dead += turns - starved;
	page.gone += starved;
}

function openPage(key: string, kind: CellKind): Page {
	const {day, hotDead, homeDead, ruralDead, weeklyRise} = Tuning.start;
	const usual = {hot: hotDead, home: homeDead, rural: ruralDead}[kind];
	const dead = usual * (0.95 + share(key) * 0.1);
	const bitten = 0.01;
	// more or fewer weeks than the shares are meant for
	const moved = Math.max(-dead, Math.max(0, 1 - dead - bitten - Sheltered) * (1 - (1 - weeklyRise) ** ((day - SharesDay) / 7)));

	return {day: FirstDay, bitten, dead: dead + moved, gone: 0};
}

/** The page of a cell, opened if need be and brought up to `day` */
export function touch(ledger: Ledger, key: string, day: number, kind: CellKind = 'home'): Page {
	const today = Math.max(FirstDay, Math.floor(day) || 0);
	const page = ledger[key] ?? (ledger[key] = openPage(key, kind));

	// also a page written when there still were living people: the save is read as it is, the people are gone
	// (rounding left alone, so that a clock turned back changes nothing)
	if (nobodyAlive() && page.bitten + unhurt(page) > 1e-9) {
		page.bitten = 0;
		page.dead = Math.max(0, 1 - page.gone);
	}

	while (page.day < today) {
		if (page.bitten < Quiet && page.dead < Quiet) {
			page.day = today;
			break;
		}

		step(page);
		page.day++;
	}

	return page;
}

/** One put down by the player */
export function fell(page: Page): void {
	const amount = Math.min(page.dead, 1 / CellPeople);
	page.dead -= amount;
	page.gone += amount;
}

/** 估：玩家身邊該有幾隻 */
export const herdSize = ({dead}: Page): number => Math.max(3, Math.min(14, Math.round(dead * 40)));

export type Fate = 'well' | 'bitten' | 'dead';

/** What has become of one neighbour: the same one falls first for as long as the page only gets worse */
export function fateOf(page: Page, id: string): Fate {
	const at = share(`${id} fate`);
	const lost = page.dead + page.gone;

	return at < lost ? 'dead' : at < lost + page.bitten ? 'bitten' : 'well';
}

/** Days that went by while the player was away */
export const daysAway = (savedAt: number, now: number): number => Math.max(0, now - savedAt) / (Tuning.game.awaySecondsPerDay * 1000) || 0;

/** Only well-formed pages of a saved book */
export function readLedger(raw: any): Ledger {
	const ledger: Ledger = {};

	for (const [key, page] of Object.entries<any>(raw ?? {})) {
		const values = [page?.day, page?.bitten, page?.dead, page?.gone];

		if (values.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)) {
			ledger[key] = {day: page.day, bitten: page.bitten, dead: page.dead, gone: page.gone};
		}
	}

	return ledger;
}
