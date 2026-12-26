// The player's game kept between visits (#4). Turns it into text and back; where the text is kept is up to the caller.

import {ArmKinds, Arms} from "./arms";
import {isDead, Survivor} from "./hunger";
import {Stash} from "./stash";
import {SupplyKinds, Supplies, SupplyLedger} from "./supplies";

/** Raise this when an old game can no longer be read: it is then left out and a new one starts */
const Version = 1;

export interface Game {
	survivor: Survivor;
	stash: Stash;
	arms: Arms;
	homeArms: Arms;
	/** What has been taken from homes and shops */
	taken: SupplyLedger['taken'];
	/** Map units */
	home: {x: number; z: number};
	/** Seconds into the story */
	story: number;
	/** When it was saved, ms since 1970 (#5 needs it to work out what happened meanwhile) */
	savedAt: number;
}

/** null when there is nothing to come back to: the dead start again */
export function writeGame(game: Game): string | null {
	return isDead(game.survivor) ? null : JSON.stringify({version: Version, ...game});
}

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function readCounts(value: any): Partial<Supplies> {
	const counts: Partial<Supplies> = {};

	for (const kind of SupplyKinds) {
		if (isAmount(value?.[kind])) {
			counts[kind] = value[kind];
		}
	}

	return counts;
}

function readArms(value: any): Arms {
	const arms: Arms = {};

	for (const kind of ArmKinds) {
		if (isAmount(value?.[kind])) {
			arms[kind] = value[kind];
		}
	}

	return arms;
}

/** null when the text is missing, damaged or from an older version */
export function readGame(text: string | null): Game | null {
	let raw: any = null;

	try {
		raw = JSON.parse(text);
	} catch (e) {
		return null;
	}

	if (raw?.version !== Version) {
		return null;
	}

	const {survivor, stash, home, story, savedAt} = raw;
	const amounts = [survivor?.food, survivor?.meals, survivor?.lived, stash?.meals, story, savedAt];

	if (!amounts.every(isAmount) || survivor.food === 0 || !Number.isFinite(home?.x) || !Number.isFinite(home?.z)) {
		return null;
	}

	return {
		survivor: {food: Math.min(1, survivor.food), meals: survivor.meals, lived: survivor.lived},
		stash: {meals: stash.meals},
		arms: readArms(raw.arms),
		homeArms: readArms(raw.homeArms),
		taken: Object.fromEntries(Object.entries(raw.taken ?? {}).map(([site, counts]) => [site, readCounts(counts)])),
		home: {x: home.x, z: home.z},
		story,
		savedAt
	};
}
