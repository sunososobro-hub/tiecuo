// Shops in the survival story (#1148, W3): what others have left on the shelves, what one may still take today, and what
// is to be said about it. Adds to supplies.ts and foraging.ts: the book there stays the only one. Pure rules.
import {BagSize, Goods, GoodsList, Offer, ShopNames, ShopReach, takeGoods} from "../foraging";
import {Health, MaxMedicine} from "../health";
import {bagLoad, isDead, Survivor} from "../hunger";
import {share} from "../ledger";
import {getInitialSupplies, getSupplies, shopSite, siteKey, SupplyKind, SupplyLedger} from "../supplies";
import {distanceAndBearing, Place} from "../survival";
import type {Outbreak} from "./scenario";
import type {ShopWords} from "./words";

/** What the player has got from each shop on one day. Plain JSON */
export interface Bought {
	day: number;
	/** By the key of the shop in the book */
	shops: Record<string, Partial<Record<Goods, number>>>;
}

export const createBought = (): Bought => ({day: 0, shops: {}});

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** As it was kept; what is damaged counts as nothing bought */
export function readBought(raw: any): Bought {
	const bought = createBought();

	if (isCount(raw?.day) && raw.shops !== null && typeof raw.shops === 'object') {
		bought.day = raw.day;

		for (const [shop, got] of Object.entries<any>(raw.shops)) {
			bought.shops[shop] = Object.fromEntries(GoodsList.filter(({goods}) => isCount(got?.[goods])).map(({goods}) => [goods, got[goods]]));
		}
	}

	return bought;
}

/**
 * Share of a shop's first stock that others have left, when the shelves of the area are at `shelves`. A shop is somewhere
 * between the first and the last to be bought out, always the same place, and water goes before food before medicine.
 * It only falls when `shelves` does, and is gone at the latest together with them.
 */
export function getLeftShare({shops, goods}: Outbreak, shelves: number, shop: string, what: Goods): number {
	const rush = shops.calmest + (shops.busiest - shops.calmest) * share(`${shop} rush`);
	const pace = 1 + (rush - 1) * goods[what];

	return Math.max(0, 1 - (1 - shelves) * pace);
}

const goodsOf = (kind: SupplyKind): Goods | undefined => GoodsList.find(({kinds}) => kinds.includes(kind))?.goods;

/** For the book of supplies: `getShelves` is asked anew each time */
export function createSold(outbreak: Outbreak, getShelves: () => number): SupplyLedger['sold'] {
	return (shop, kind) => {
		const what = goodsOf(kind);

		return what ? 1 - getLeftShare(outbreak, getShelves(), shop, what) : 0;
	};
}

export type Level = 'full' | 'less' | 'few' | 'none';

/** 估：剩這幾成以上看起來是滿的、是少了一些 */
const LooksFull = 0.8;
const LooksLess = 0.3;

export const getLevel = (left: number): Level => (
	left <= 0 ? 'none' : left < LooksLess ? 'few' : left < LooksFull ? 'less' : 'full'
);

/** One kind of goods as it is seen from the door */
export interface Shelf {
	goods: Goods;
	place: Place;
	level: Level;
	/** One has had one's share today */
	isLimited: boolean;
}

/** As they are read: from what is gone first to what is gone last */
const GoodsOrder: Goods[] = ['water', 'food', 'medicine'];

export interface Counter {
	/** The kinds of shop, never the names of real ones */
	name: string;
	shelves: Shelf[];
	/** Portions of each a day; null while one can have as many as one likes */
	ration: Outbreak['ration'] | null;
	/** Everything that was ever for sale here is gone */
	isEmpty: boolean;
}

const sum = (kinds: SupplyKind[], supplies: Record<SupplyKind, number>): number => kinds.reduce((all, kind) => all + supplies[kind], 0);

/** What has been bought there today */
export function countBought(bought: Bought, day: number, shop: string, goods: Goods): number {
	return bought.day === Math.floor(day) ? bought.shops[shop]?.[goods] ?? 0 : 0;
}

/** The shops within reach, each kind of goods at the nearest one that still gives it out. Null when there is none */
export function lookAtShops(
	places: Place[], ledger: SupplyLedger, lat: number, lon: number, bought: Bought, day: number, ration: Outbreak['ration'] | null
): Counter | null {
	const near = places
		.filter(({shop}) => ShopNames[shop])
		.map(place => ({place, distance: distanceAndBearing(lat, lon, place.lat, place.lon).distance}))
		.filter(({distance}) => distance <= ShopReach)
		.sort((a, b) => a.distance - b.distance)
		.map(({place}) => place);

	if (near.length === 0) {
		return null;
	}

	const shelves: Shelf[] = [];

	for (const goods of GoodsOrder) {
		const {kinds} = GoodsList.find(item => item.goods === goods);
		const sold = near.map(place => {
			const site = shopSite(place);
			const first = sum(kinds, getInitialSupplies(site, ledger.worldSeed));
			const level = getLevel(sum(kinds, getSupplies(ledger, site)) / (first || 1));

			return {goods, place, level, first, isLimited: ration !== null && countBought(bought, day, siteKey(site), goods) >= ration[goods]};
		}).filter(({first}) => first > 0);
		const found = sold.find(({level, isLimited}) => level !== 'none' && !isLimited) ?? sold.find(({level}) => level !== 'none') ?? sold[0];

		if (found) {
			shelves.push({goods, place: found.place, level: found.level, isLimited: found.isLimited});
		}
	}

	const used = shelves.map(({place}) => place);

	return {
		name: Array.from(new Set((used.length ? used : [near[0]]).map(({shop}) => ShopNames[shop]))).join('、'),
		shelves, ration, isEmpty: shelves.every(({level}) => level === 'none')
	};
}

const canCarry = (survivor: Survivor, {medicine}: Health, goods: Goods): boolean => (
	!isDead(survivor) && bagLoad(survivor, medicine) < BagSize && (goods !== 'medicine' || medicine < MaxMedicine)
);

const isThere = ({level, isLimited}: Shelf): boolean => level !== 'none' && !isLimited;

/** One portion into the bag. Money is no matter in this story. False when nothing was got */
export function buyGoods(
	ledger: SupplyLedger, {name, shelves}: Counter, survivor: Survivor, health: Health, goods: Goods, bought: Bought, day: number
): boolean {
	const shelf = shelves.find(one => one.goods === goods);
	const offer: Offer = {name, from: shelf && isThere(shelf) ? {[goods]: shelf.place} : {}};

	if (!takeGoods(ledger, offer, survivor, health, goods, false)) {
		return false;
	}

	if (bought.day !== Math.floor(day)) {
		bought.day = Math.floor(day);
		bought.shops = {};
	}

	const shop = siteKey(shopSite(shelf.place));
	const here = bought.shops[shop] ?? (bought.shops[shop] = {});
	here[goods] = (here[goods] ?? 0) + 1;

	return true;
}

export interface CounterView {
	title: string;
	/** How much is in the bag */
	bag: string;
	/** How many of each one may have in a day, or that there is nothing left at all */
	note: string;
	/** `canTake`: one press puts one portion into the bag */
	shelves: {goods: Goods; label: string; note: string; level: Level; canTake: boolean}[];
}

/** What the screen says: how full each shelf is, what one may still take, and no prices */
export function describeCounter({name, shelves, ration, isEmpty}: Counter, survivor: Survivor, health: Health, words: ShopWords): CounterView {
	const limits = shelves.filter(({level}) => level !== 'none').map(({goods}) => `${words.goods[goods]} ${ration?.[goods]}`).join('、');

	return {
		title: name, bag: `${words.bag} ${bagLoad(survivor, health.medicine)}/${BagSize}`,
		note: isEmpty ? words.allGone : ration ? words.rationed + limits : '',
		shelves: shelves.map(shelf => {
			const {goods, level, isLimited} = shelf;
			const canTake = isThere(shelf) && canCarry(survivor, health, goods);

			return {
				goods, level, canTake, label: `${canTake ? words.take : ''}${words.goods[goods]}`,
				note: level !== 'none' && isLimited ? words.hadYours : words.levels[level]
			};
		})
	};
}
