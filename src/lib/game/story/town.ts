// How the street goes down from day to day in the survival story (#1148, W6): what has become of each shop, whether there is power,
// water and a signal, how much traffic is left, and where the cars of those who fled stand. Only from the days the events began, so
// the same street is the same again whenever one comes by, and nothing of it has to be kept. Pure numbers
import type {ShopKindName} from "../shopKinds";
import type {GiveWayNumbers} from "../giveWay";
import {share} from "../ledger";

type Begun = Record<string, number>;

/** `town` of outbreak.json */
export interface TownNumbers {
	shops: {
		/** From the first shop that stays shut to the last, days; the same for those that are pried open and that burn */
		closeDays: number; pryDays: number; burnDays: number;
		/** Share of the shut ones that is pried open, and share of those that burns */
		pried: number; burnt: number;
	};
	/** Days until one without water is at the end, and what one portion gives back (0..1); counts only once the water is off */
	thirst: {days: number; drink: number};
	/** Metres the light one carries is seen in the dark once the power is off */
	torchReach: number;
	/** Share of the traffic that is still about in each stage */
	traffic: Record<string, number>;
	/** The cars of those who flee: at most so many around the player, on that share of the roads that are wide enough, so many metres apart, and a gap to get through after so many */
	jam: {most: number; phoneMost: number; roads: number; gap: number; rowOf: number; hole: number};
	/** The traffic lets one through who is wedged in it: after so many seconds of pushing, those so many metres around move over so far (W9) */
	giveWay: GiveWayNumbers;
	/** The garbage truck comes so often a day, and stops for the bags every so many metres */
	garbage: {perDay: number; kmh: number; stopEvery: number; stopSeconds: number};
	/** How many riders who deliver, and how many ambulances, come by in a day of each stage */
	delivery: Record<string, number>;
	ambulance: Record<string, number>;
	/**
	 * Bags at the roadside near the shops, one heap every so many metres: in piles, how big it is on the first day without the truck, how
	 * much comes on top in a day, and the most of one heap. At most so many piles are drawn around the player
	 */
	rubbish: {every: number; first: number; perDay: number; piles: number; most: number; phoneMost: number};
	/** The roadblock stands so many metres before the shop nearest to home */
	roadblock: {fromShop: number};
	/** In which share of the nights somebody carries things out of a shop that was pried open, and how many of them */
	looters: {share: number; people: number};
	/** Seconds between two vehicles heard passing, between two horns where they stand in line, and between two dogs once nothing else is left */
	sounds: {passEvery: number; hornEvery: number; dogEvery: number};
}

export type ShopFace = 'open' | 'closed' | 'pried' | 'burnt';
export const ShopFaces: ShopFace[] = ['open', 'closed', 'pried', 'burnt'];

/** They sell as long as there is anything: shut only when nobody keeps order any more */
const Staples: ShopKindName[] = ['supermarket', 'convenience', 'hypermarket'];
/** Kinds of buildings that have a shop front to shut */
const Shuts: ShopKindName[] = [...Staples, 'breakfast', 'drinks', 'coffee', 'eatery', 'fastFood', 'retail'];

/** The days from which on a shop is shut, pried open and burnt; Infinity: never */
export function getShopDays({shops}: TownNumbers, begun: Begun, seed: number, id: number, kind: ShopKindName): Record<Exclude<ShopFace, 'open'>, number> {
	const draw = (what: string): number => share(`${seed} shop ${id} ${what}`);
	const from = (event: string, days: number, what: string): number => (begun[event] ?? Infinity) + days * draw(what);
	const isStaple = Staples.includes(kind);
	const closed = Shuts.includes(kind) ? from(isStaple ? 'policeGone' : 'closedToday', isStaple ? shops.closeDays / 3 : shops.closeDays, 'shuts') : Infinity;
	const pried = draw('is pried') < shops.pried ? Math.max(closed, from('shopsPried', shops.pryDays, 'pried')) : Infinity;

	return {closed, pried, burnt: draw('burns') < shops.burnt ? Math.max(pried, from('burntShops', shops.burnDays, 'burnt')) : Infinity};
}

/** What has become of a shop: always the same one, and it only gets worse */
export function getShopFace(numbers: TownNumbers, begun: Begun, day: number, seed: number, id: number, kind: ShopKindName): ShopFace {
	const {closed, pried, burnt} = getShopDays(numbers, begun, seed, id, kind);

	return day >= burnt ? 'burnt' : day >= pried ? 'pried' : day >= closed ? 'closed' : 'open';
}

export const hasPower = (begun: Begun): boolean => begun.blackout === undefined;
export const hasWater = (begun: Begun): boolean => begun.waterStops === undefined;

/** What reaches the phone: nothing of what happens once there is no signal. What came before stays */
export const getReceived = (begun: Begun): Begun => Object.fromEntries(
	Object.entries(begun).filter(([, day]) => !(day >= begun.noSignal))
);

/** 1 is quenched, 0 at the end. As it was while the taps run */
export const getThirst = ({thirst}: TownNumbers, water: number, begun: Begun, seconds: number, daySeconds: number): number => (
	hasWater(begun) ? 1 : Math.max(0, water - seconds / (thirst.days * daySeconds))
);

/** One portion, from the bag first and then from what is put away. The new state, or null: there is none, or it would be wasted */
export function drinkWater({thirst}: TownNumbers, water: number, bag: {water: number}, home: {water: number} | null): number | null {
	const from = bag.water >= 1 ? bag : home?.water >= 1 ? home : null;

	if (!from || water > 1 - thirst.drink / 2) {
		return null;
	}

	from.water--;

	return Math.min(1, water + thirst.drink);
}

/** Is a vehicle still about, when this one has such a number (0..1)? One that has gone does not come back while the share falls */
export const isStillAbout = ({traffic}: TownNumbers, stage: string, draw: number): boolean => draw < (traffic[stage] ?? 1);

/** What is drawn of a shop: names of the route list */
export interface ShopLook {
	model: string;
	/** Before its front */
	cover: 'shut' | 'pried' | null;
	isBurnt: boolean;
}

/** Full, with little left, and empty, by the model the shop has in the other games */
const Stocked: Record<string, [string, string, string]> = {
	supermarket: ['supermarket', 'supermarketLow', 'supermarketEmpty'],
	storeFrontPlum: ['conveniencePlum', 'conveniencePlumLow', 'conveniencePlumEmpty'],
	storeFrontBrick: ['convenienceBrick', 'convenienceBrickLow', 'convenienceBrickEmpty']
};

/** @param left share of its first stock. The looted convenience store is the one the other games always have */
export function getShopLook(model: string, face: ShopFace, left: number): ShopLook {
	const stocked = Stocked[model];
	const isOpenedUp = face === 'pried' || face === 'burnt';
	const isStore = model.startsWith('storeFront');

	return {
		model: !stocked || isOpenedUp && isStore ? model : stocked[isOpenedUp || left <= 0 ? 2 : left < 0.8 ? 1 : 0],
		cover: face === 'open' || isOpenedUp && isStore ? null : isOpenedUp ? 'pried' : 'shut',
		isBurnt: face === 'burnt'
	};
}

/** Where a shutter hangs before the front of each kind, metres: how far out, from which height, and how many pieces of `ShutterWide` side by side */
export const ShutterWide = 1.3;
export const ShopFronts: Partial<Record<ShopKindName, {out: number; floor: number; pieces: number}>> = {
	breakfast: {out: 1.5, floor: 0.1, pieces: 5},
	drinks: {out: 1.5, floor: 0.1, pieces: 5},
	coffee: {out: 1.5, floor: 0.1, pieces: 5},
	retail: {out: 1.5, floor: 0.1, pieces: 5},
	eatery: {out: 1.6, floor: 0.1, pieces: 5},
	fastFood: {out: 1.15, floor: 0.1, pieces: 5},
	supermarket: {out: 1.75, floor: 0.1, pieces: 9},
	convenience: {out: 0.13, floor: 0.06, pieces: 5}
};

/** Every mistake in `town` of outbreak.json, a line for each */
export function findTownMistakes(town: any, stages: string[]): string[] {
	const found: string[] = [];
	const Share: [number, number] = [0, 1];
	const PerDay: [number, number] = [0, 60];
	const Ranges: Record<string, Record<string, [number, number]>> = {
		shops: {closeDays: [0, 5], pryDays: [0, 5], burnDays: [0, 5], pried: Share, burnt: Share},
		thirst: {days: [0.2, 10], drink: [0.05, 1]},
		traffic: Object.fromEntries(stages.map(stage => [stage, Share])),
		jam: {most: [0, 40], phoneMost: [0, 24], roads: Share, gap: [0.5, 20], rowOf: [1, 40], hole: [4, 40]},
		giveWay: {after: [0.5, 30], reach: [4, 40], aside: [0, 4]},
		garbage: {perDay: [0, 6], kmh: [3, 40], stopEvery: [5, 300], stopSeconds: [0, 60]},
		delivery: Object.fromEntries(stages.map(stage => [stage, PerDay])),
		ambulance: Object.fromEntries(stages.map(stage => [stage, PerDay])),
		rubbish: {every: [8, 300], first: [0, 4], perDay: [0, 10], piles: [0, 4], most: [0, 60], phoneMost: [0, 40]},
		roadblock: {fromShop: [20, 200]},
		looters: {share: Share, people: [1, 3]},
		sounds: {passEvery: [1, 600], hornEvery: [1, 600], dogEvery: [2, 600]}
	};
	const number = (where: string, value: unknown, [least, most]: [number, number]): void => {
		if (typeof value !== 'number' || !(value >= least && value <= most)) {
			found.push(`outbreak.town.${where}：${JSON.stringify(value)} 要在 ${least}～${most}`);
		}
	};
	const keys = (where: string, value: any, known: string[]): void => {
		Object.keys(value ?? {}).filter(key => !known.includes(key)).forEach(key => found.push(`outbreak.town${where}：不認得「${key}」`));
	};

	keys('', town, [...Object.keys(Ranges), 'torchReach']);
	number('torchReach', town?.torchReach, [0, 60]);

	for (const [part, ranges] of Object.entries(Ranges)) {
		keys(`.${part}`, town?.[part], Object.keys(ranges));
		Object.entries(ranges).forEach(([key, range]) => number(`${part}.${key}`, town?.[part]?.[key], range));
	}

	stages.slice(2).forEach((stage, i) => {
		if (town?.traffic?.[stage] > town?.traffic?.[stages[i + 1]]) {
			found.push(`outbreak.town.traffic.${stage}：車不能比前一個階段多`);
		}
	});

	return found;
}
