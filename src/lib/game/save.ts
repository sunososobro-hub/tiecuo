// The player's game kept between visits (#4). Turns it into text and back; where the text is kept is up to the caller.

import {ArmKinds, Arms} from "./arms";
import {GunKinds, MaxRounds, Rounds} from "./guns";
import {Ledger, readLedger} from "./ledger";
import {createHealth, Health, MaxMedicine} from "./health";
import {isDead, Survivor} from "./hunger";
import {readWho, Who} from "./who";
import {Stash} from "./stash";
import {readTally, Tally} from "./records";
import {SupplyKinds, Supplies, SupplyLedger} from "./supplies";
import {Tuning} from "./tuning";
import type {Body} from "./grapple";
import {readStory, Story} from "./story/progress";
import {Knocks, readKnocks} from "./story/knocks";
import {Bought, readBought} from "./story/shopping";
import {readStreet, StreetKept} from "./story/streetDead";
import {readRoadblock, Roadblock} from "./story/roadblock";
import {KeptCar, readCars} from "./story/trunk";
import {PatrolKept, readPatrol} from "./story/patrol";

/** Raise this when an old game can no longer be read: it is then left out and a new one starts */
const Version = 1;

/** The name the game is kept under in the browser */
export const SaveKey = 'survival';

/** Where one stands, map units; `yaw` as the walking person's, `in` under a roof */
export interface Spot {
	x: number;
	z: number;
	yaw: number;
	in?: boolean;
}

/** The vehicle one was driving when the page was left (#612): it stands there again */
export interface LeftCar {
	kind: 'scooter' | 'car';
	color: number;
	x: number;
	z: number;
	heading: number;
}

export interface Game {
	survivor: Survivor;
	stash: Stash;
	arms: Arms;
	homeArms: Arms;
	/** Rounds in the pocket (#37); games saved before the guns have none */
	rounds?: Rounds;
	/** What has been taken from homes and shops */
	taken: SupplyLedger['taken'];
	/** The wound (#4); games saved before it have none */
	health?: Health;
	/** Health and raincoat (#543); games saved before them have both whole */
	body?: Body;
	/** Doors and windows at home are nailed shut (#24) */
	boarded?: boolean;
	/** The book of the outbreak (#5); games saved before it have none */
	ledger?: Ledger;
	/** Map units */
	home: {x: number; z: number};
	/** Where one was last (#612); games saved before it have none and wake at home */
	at?: Spot;
	car?: LeftCar;
	/** Who the player is (#292); games saved before it have none and keep the old look */
	who?: Who;
	/** Meals the family would have eaten and has not (#292) */
	familyOwed?: number;
	/** Seconds into the story */
	story: number;
	/** Only in the survival story (#1148): how far it has come, what has been read on the phone, what was bought today, the tank, and who came to the door */
	survival?: {
		progress: Story; read: string[]; bought?: Bought; tank?: number; knocks?: Knocks; street?: StreetKept; water?: number; roadblock?: Roadblock; goals?: string[];
		/** Every vehicle somebody has been in, where it was left, with what is in it; what the neighbourhood watch was told; and the day on which it was won */
		cars?: KeptCar[]; patrol?: PatrolKept; won?: number;
	};
	/** Who went down in this game (#546); games saved before it start from nothing */
	tally?: Tally;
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

function readRounds(value: any): Rounds {
	return Object.fromEntries(GunKinds
		.filter(kind => isAmount(value?.[kind]) && value[kind] > 0)
		.map(kind => [kind, Math.min(MaxRounds[kind], Math.floor(value[kind]))]));
}

/** Half the width of the map, map units */
const WorldReach = 20037509;
const isOnMap = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= WorldReach;

function readSpot(value: any): Spot | null {
	return isOnMap(value?.x) && isOnMap(value.z) && Number.isFinite(value.yaw) ?
		{x: value.x, z: value.z, yaw: value.yaw, ...(value.in === true ? {in: true} : {})} : null;
}

function readCar(value: any): LeftCar | null {
	return ['scooter', 'car'].includes(value?.kind) && isAmount(value.color) &&
		isOnMap(value.x) && isOnMap(value.z) && Number.isFinite(value.heading) ?
		{kind: value.kind, color: value.color, x: value.x, z: value.z, heading: value.heading} : null;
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

	const medicine = isAmount(raw.health?.medicine) ? Math.min(MaxMedicine, raw.health.medicine) : 0;

	// games saved before water and money have none of them
	const or = (value: unknown, otherwise: number): number => isAmount(value) ? value : otherwise;

	return {
		survivor: {
			food: Math.min(1, survivor.food),
			meals: survivor.meals,
			water: or(survivor.water, 0),
			money: or(survivor.money, Tuning.game.startMoney),
			lived: survivor.lived
		},
		stash: {meals: stash.meals, water: or(stash.water, 0), medicine: or(stash.medicine, 0)},
		arms: readArms(raw.arms),
		homeArms: readArms(raw.homeArms),
		...(raw.rounds ? {rounds: readRounds(raw.rounds)} : {}),
		taken: Object.fromEntries(Object.entries(raw.taken ?? {}).map(([site, counts]) => [site, readCounts(counts)])),
		health: ['cut', 'bite'].includes(raw.health?.wound) && isAmount(raw.health.left) ?
			{wound: raw.health.wound, left: raw.health.left, medicine} :
			{...createHealth(), medicine},
		ledger: readLedger(raw.ledger),
		...(isAmount(raw.body?.hp) && raw.body.hp > 0 && isAmount(raw.body.coat) ?
			{body: {hp: Math.min(1, raw.body.hp), coat: Math.min(Tuning.game.coatBlocks, Math.floor(raw.body.coat))}} : {}),
		home: {x: home.x, z: home.z},
		...(readSpot(raw.at) ? {at: readSpot(raw.at)} : {}),
		...(readCar(raw.car) ? {car: readCar(raw.car)} : {}),
		...(readWho(raw.who) ? {who: readWho(raw.who)} : {}),
		...(isAmount(raw.familyOwed) ? {familyOwed: raw.familyOwed} : {}),
		...(raw.boarded === true ? {boarded: true} : {}),
		...(raw.tally ? {tally: readTally(raw.tally)} : {}),
		...(readStory(raw.survival?.progress) ? {survival: {
			progress: readStory(raw.survival.progress),
			read: Array.isArray(raw.survival.read) ? raw.survival.read.filter((key: unknown) => typeof key === 'string') : [],
			...(raw.survival.bought ? {bought: readBought(raw.survival.bought)} : {}),
			...(raw.survival.knocks ? {knocks: readKnocks(raw.survival.knocks)} : {}),
			...(raw.survival.street ? {street: readStreet(raw.survival.street)} : {}),
			...(readRoadblock(raw.survival.roadblock) ? {roadblock: readRoadblock(raw.survival.roadblock)} : {}),
			...(Array.isArray(raw.survival.goals) ? {goals: raw.survival.goals.filter((id: unknown) => typeof id === 'string')} : {}),
			...(Array.isArray(raw.survival.cars) ? {cars: readCars(raw.survival.cars)} : {}),
			...(raw.survival.patrol ? {patrol: readPatrol(raw.survival.patrol)} : {}),
			...(isAmount(raw.survival.won) ? {won: raw.survival.won} : {}),
			...(isAmount(raw.survival.tank) ? {tank: Math.min(1, raw.survival.tank)} : {}),
			...(isAmount(raw.survival.water) ? {water: Math.min(1, raw.survival.water)} : {})
		}} : {}),
		story,
		savedAt
	};
}
