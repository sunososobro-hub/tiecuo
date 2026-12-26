import {isDead, Survivor} from "./hunger";
import {FoodKinds, getSupplies, isEmptyHome, ShopType, shopSite, Site, SupplyLedger, takeSupplies, totalFood} from "./supplies";
import {Health, MaxMedicine} from "./health";
import {LedgerBuilding} from "./households";
import {distanceAndBearing, Place} from "./survival";

// Taking food out of a shop (#4): it leaves the supply book (#36) and goes into the player's bag.
// One 人天 of the book is one 乾糧: a meal fills 0.6 and a full stomach lasts 1.5 days, so a meal lasts about a day.

/** 估：離店家多近才拿得到，公尺。地圖上店家常常只有一個點，在房子中間 */
export const ShopReach = 25;
/** 估：身上最多帶幾份 */
export const BagSize = 6;

const ShopNames: Partial<Record<ShopType, string>> = {convenience: '便利商店', supermarket: '超市'};

export interface Offer {
	place: Place;
	/** The kind of shop, never the name of a real one */
	name: string;
	/** Is there anything left to eat */
	stocked: boolean;
}

/** The nearest food shop within reach; an empty one only when no other has food. Null when there is none */
export function findShop(places: Place[], ledger: SupplyLedger, lat: number, lon: number): Offer | null {
	let best: Offer & {distance: number} = null;

	for (const place of places) {
		const name = ShopNames[place.shop];

		if (!name) {
			continue;
		}

		const {distance} = distanceAndBearing(lat, lon, place.lat, place.lon);

		if (distance > ShopReach) {
			continue;
		}

		const stocked = totalFood(getSupplies(ledger, shopSite(place))) > 0;

		if (!best || (stocked && !best.stocked) || (stocked === best.stocked && distance < best.distance)) {
			best = {place, name, stocked, distance};
		}
	}

	return best && {place: best.place, name: best.name, stocked: best.stocked};
}

/** Fills the bag from the shop, meals first. Returns how many portions were really there */
export function takeFood(ledger: SupplyLedger, {place}: Offer, survivor: Survivor): number {
	if (isDead(survivor)) {
		return 0;
	}

	let got = 0;

	for (const kind of FoodKinds) {
		got += takeSupplies(ledger, shopSite(place), kind, BagSize - survivor.meals - got);
	}

	survivor.meals += got;

	return got;
}

/** The nearest place with medicine within reach that has some left, or null */
export function findPharmacy(places: Place[], ledger: SupplyLedger, lat: number, lon: number): Place | null {
	return places.find(place => (
		place.shop === 'pharmacy' && distanceAndBearing(lat, lon, place.lat, place.lon).distance <= ShopReach &&
		getSupplies(ledger, shopSite(place)).medicine > 0
	)) ?? null;
}

/** Takes what there is room for; returns how many */
export function takeMedicine(ledger: SupplyLedger, site: Site, health: Health): number {
	const got = takeSupplies(ledger, site, 'medicine', MaxMedicine - health.medicine);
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
		survivor.meals < BagSize && totalFood(left) > 0 && '吃的',
		health.medicine < MaxMedicine && left.medicine > 0 && '藥'
	].filter(Boolean);

	return kinds.length ? kinds.join('和') : null;
}

export function takeLeft(ledger: SupplyLedger, building: LedgerBuilding, survivor: Survivor, health: Health): void {
	if (!findLeft(ledger, building, survivor, health)) {
		return;
	}

	for (const kind of FoodKinds) {
		survivor.meals += takeSupplies(ledger, {building}, kind, BagSize - survivor.meals);
	}

	takeMedicine(ledger, {building}, health);
}

/** What the screen says about the shop; how much is left is not told */
export function describeOffer({name, stocked}: Offer, survivor: Survivor): {text: string; canTake: boolean} {
	if (!stocked) {
		return {text: `${name}　架上空了`, canTake: false};
	}

	return survivor.meals >= BagSize ? {text: `${name}　背包滿了`, canTake: false} : {text: name, canTake: true};
}
