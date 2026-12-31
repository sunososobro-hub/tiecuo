import {bagLoad, isDead, Survivor} from "./hunger";
import {FoodKinds, getSupplies, isEmptyHome, ShopType, shopSite, Site, SupplyKind, SupplyLedger, takeSupplies, totalFood} from "./supplies";
import {Health, MaxMedicine} from "./health";
import {LedgerBuilding} from "./households";
import {distanceAndBearing, Place} from "./survival";

// Getting food, water and medicine out of shops (#4, #64): it leaves the supply book (#36) and goes into the player's bag.
// One press is one portion. On the first day the shops are still open and it costs money; after that nobody is there.
// One 人天 of the book is one 乾糧: a meal fills 0.6 and a full stomach lasts 1.5 days, so a meal lasts about a day.

/** 估：離店家多近才拿得到，公尺。地圖上店家常常只有一個點，在房子中間 */
export const ShopReach = 25;
/** 估：背包裝得下幾份，乾糧、水、藥合起來算 */
export const BagSize = 6;

export type Goods = 'food' | 'water' | 'medicine';

export const GoodsList: {goods: Goods; label: string; price: number; kinds: SupplyKind[]}[] = [
	// prices are 估
	{goods: 'food', label: '乾糧', price: 80, kinds: ['meal', 'snack']},
	{goods: 'water', label: '水', price: 20, kinds: ['drink']},
	{goods: 'medicine', label: '藥', price: 150, kinds: ['medicine']}
];

export const ShopNames: Partial<Record<ShopType, string>> = {
	convenience: '便利商店', supermarket: '超市', grocery: '雜貨店', pharmacy: '藥局', market: '菜市場', breakfast: '早餐店'
};

export interface Offer {
	/** The kinds of shop, never the names of real ones */
	name: string;
	/** Where each thing comes from; what no shop in reach has left is not listed */
	from: Partial<Record<Goods, Place>>;
}

function left(ledger: SupplyLedger, place: Place, kinds: SupplyKind[]): number {
	const supplies = getSupplies(ledger, shopSite(place));

	return kinds.reduce((sum, kind) => sum + supplies[kind], 0);
}

/** What the shops within reach have, each thing from the nearest one that has it. Null when there is no shop */
export function findShop(places: Place[], ledger: SupplyLedger, lat: number, lon: number): Offer | null {
	const near = places
		.filter(place => ShopNames[place.shop])
		.map(place => ({place, distance: distanceAndBearing(lat, lon, place.lat, place.lon).distance}))
		.filter(({distance}) => distance <= ShopReach)
		.sort((a, b) => a.distance - b.distance);

	if (near.length === 0) {
		return null;
	}

	const from: Offer['from'] = {};

	for (const {goods, kinds} of GoodsList) {
		const found = near.find(({place}) => left(ledger, place, kinds) > 0);

		if (found) {
			from[goods] = found.place;
		}
	}

	const used = Object.values(from);
	const names = (used.length ? used : [near[0].place]).map(place => ShopNames[place.shop]);

	return {name: Array.from(new Set(names)).join('、'), from};
}

/** Is there a place in the bag for one more of this */
function hasRoom(survivor: Survivor, health: Health, goods: Goods): boolean {
	return bagLoad(survivor, health.medicine) < BagSize && (goods !== 'medicine' || health.medicine < MaxMedicine);
}

/** Puts one portion into the bag, paying for it while the shops are open. False when nothing was got */
export function takeGoods(ledger: SupplyLedger, offer: Offer, survivor: Survivor, health: Health,
	goods: Goods, paying: boolean): boolean {
	const {price, kinds} = GoodsList.find(item => item.goods === goods);
	const place = offer.from[goods];

	if (!place || isDead(survivor) || !hasRoom(survivor, health, goods) || (paying && survivor.money < price)) {
		return false;
	}

	if (!kinds.some(kind => takeSupplies(ledger, shopSite(place), kind, 1) > 0)) {
		return false;
	}

	if (goods === 'medicine') {
		health.medicine++;
	} else {
		survivor[goods === 'food' ? 'meals' : 'water']++;
	}

	if (paying) {
		survivor.money -= price;
	}

	return true;
}

export interface ShopView {
	text: string;
	buttons: {goods: Goods; label: string}[];
}

/** What the screen says about the shops; how much they have left is not told */
export function describeOffer({name, from}: Offer, survivor: Survivor, health: Health, paying: boolean): ShopView {
	const stocked = GoodsList.filter(({goods}) => from[goods]);

	if (stocked.length === 0) {
		return {text: `${name}　架上空了`, buttons: []};
	}

	const text = `${name}　背包 ${bagLoad(survivor, health.medicine)}/${BagSize}${paying ? `　錢 $${survivor.money}` : '　沒人顧店'}`;
	const buttons = stocked
		.filter(({goods, price}) => hasRoom(survivor, health, goods) && (!paying || survivor.money >= price))
		.map(({goods, label, price}) => ({goods, label: paying ? `${label} $${price}` : `拿${label}`}));

	return {text, buttons};
}

/** Takes what there is room for; returns how many */
export function takeMedicine(ledger: SupplyLedger, site: Site, health: Health, room: number = MaxMedicine): number {
	const got = takeSupplies(ledger, site, 'medicine', Math.min(room, MaxMedicine - health.medicine));
	health.medicine += got;

	return got;
}

/** 估：翻空屋幾成會被鐵皮割傷 */
export const CutShare = 0.15;

/** What turning an empty home over would give: null when there is nothing, or no room for it */
export function findLeft(ledger: SupplyLedger, building: LedgerBuilding, survivor: Survivor, health: Health): string | null {
	if (isDead(survivor) || !isEmptyHome(building, ledger.worldSeed)) {
		return null;
	}

	const left = getSupplies(ledger, {building});
	const kinds = [
		hasRoom(survivor, health, 'food') && totalFood(left) > 0 && '吃的',
		hasRoom(survivor, health, 'medicine') && left.medicine > 0 && '藥'
	].filter(Boolean);

	return kinds.length ? kinds.join('和') : null;
}

export function takeLeft(ledger: SupplyLedger, building: LedgerBuilding, survivor: Survivor, health: Health): void {
	if (!findLeft(ledger, building, survivor, health)) {
		return;
	}

	// one place is kept for medicine, the rest is food first
	const left = getSupplies(ledger, {building});
	const forMedicine = Math.min(1, left.medicine, MaxMedicine - health.medicine);

	for (const kind of FoodKinds) {
		survivor.meals += takeSupplies(ledger, {building}, kind, BagSize - bagLoad(survivor, health.medicine) - forMedicine);
	}

	takeMedicine(ledger, {building}, health, BagSize - bagLoad(survivor, health.medicine));
}
