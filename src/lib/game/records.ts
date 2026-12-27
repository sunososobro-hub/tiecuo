// What the player has done in the zombie game (#545): it goes on over every new game, so it is kept apart from the
// save. Counts only: there are no hit points in the game, so there is no damage here.

import {ArmKinds, ArmLabels} from "./arms";
import {isGun} from "./fight";
import type {Weapon} from "./dead";
import type {Storage} from "./slots";

/** The name they are kept under. `slots.ts` never touches it: starting with somebody new keeps them */
export const RecordsKey = 'survival.records';

export const RecordWeapons: readonly Weapon[] = [...ArmKinds, 'hand'];

export interface Records {
	/** How many went down by each weapon; one without a kill is left out */
	kills: Partial<Record<Weapon, number>>;
	/** Rounds fired, and those that reached one of the dead */
	shots: number;
	shotHits: number;
	/** Blows and shots that landed */
	hits: number;
	bites: number;
	/** Shots in the head */
	heads: number;
	/** Run over (#546) */
	ran: number;
	/** The most that went down in one game */
	best: number;
}

/** Those that went down in one game (#546): shot (or struck), of those in the head, and run over */
export interface Tally {
	shot: number;
	heads: number;
	ran: number;
}

export const createTally = (): Tally => ({shot: 0, heads: 0, ran: 0});

export const countTally = ({shot, ran}: Tally): number => shot + ran;

/** One that went down, by how the last blow came: wounded by a gun and then run over is run over */
export function addDown(tally: Tally, how: 'shot' | 'head' | 'ran'): void {
	if (how === 'ran') {
		tally.ran++;
		return;
	}

	tally.shot++;
	tally.heads += how === 'head' ? 1 : 0;
}

/** One run over, for the records over all games */
export function countRunOver(records: Records): void {
	records.ran++;
}

/** What cannot be read counts as nothing */
export function readTally(raw: any): Tally {
	const shot = readCount(raw?.shot);

	return {shot, heads: Math.min(shot, readCount(raw?.heads)), ran: readCount(raw?.ran)};
}

export const createRecords = (): Records => ({kills: {}, shots: 0, shotHits: 0, hits: 0, bites: 0, heads: 0, ran: 0, best: 0});

/** One swing or shot that was really made: a trigger pulled on an empty gun is none, and is not to be passed on */
export function countStrike(records: Records, weapon: Weapon, isHit: boolean, isDown: boolean, isHead: boolean = false): void {
	if (isGun(weapon === 'hand' ? null : weapon)) {
		records.shots++;
		records.shotHits += isHit ? 1 : 0;
	}

	records.hits += isHit ? 1 : 0;
	records.heads += isHit && isHead ? 1 : 0;

	if (isDown) {
		records.kills[weapon] = (records.kills[weapon] ?? 0) + 1;
	}
}

/** The same round going on into the next one: another hit, not another shot (#571) */
export function countThrough(records: Records, weapon: Weapon, isDown: boolean, isHead: boolean): void {
	records.hits++;
	records.heads += isHead ? 1 : 0;

	if (isDown) {
		records.kills[weapon] = (records.kills[weapon] ?? 0) + 1;
	}
}

export function countBite(records: Records): void {
	records.bites++;
}

const readCount = (value: unknown): number => (
	typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
);

/** What cannot be read counts as nothing: records begin anew instead of stopping the game */
export function readRecords(text: string | null): Records {
	let raw: any = null;

	try {
		raw = JSON.parse(text);
	} catch (e) {
		// damaged: as if there were none
	}

	const records = createRecords();

	for (const weapon of RecordWeapons) {
		const count = readCount(raw?.kills?.[weapon]);

		if (count > 0) {
			records.kills[weapon] = count;
		}
	}

	records.shots = readCount(raw?.shots);
	records.shotHits = Math.min(records.shots, readCount(raw?.shotHits));
	records.hits = readCount(raw?.hits);
	records.bites = readCount(raw?.bites);
	records.heads = readCount(raw?.heads);
	records.ran = readCount(raw?.ran);
	records.best = readCount(raw?.best);

	return records;
}

/** Reads, counts and writes at once: a second tab, or a page dropped by the phone, loses nothing */
export function changeRecords(storage: Storage, change: (records: Records) => void): void {
	const records = readRecords(storage.getItem(RecordsKey));
	change(records);
	storage.setItem(RecordsKey, JSON.stringify(records));
}

export const getWeaponLabel = (weapon: Weapon): string => weapon === 'hand' ? '空手' : ArmLabels[weapon];

export const countKills = ({kills, ran}: Records): number => RecordWeapons.reduce((sum, weapon) => sum + (kills[weapon] ?? 0), ran);

/** 「67%」, or a dash before the first shot */
export const describeAccuracy = ({shots, shotHits}: Records): string => (
	shots > 0 ? `${Math.round(shotHits / shots * 100)}%` : '—'
);
