import {isDead, Survivor} from "./hunger";
import {FoodKinds, getSupplies, ShopType, shopSite, SupplyLedger, takeSupplies, totalFood} from "./supplies";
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

/** What the screen says about the shop; how much is left is not told */
export function describeOffer({name, stocked}: Offer, survivor: Survivor): {text: string; canTake: boolean} {
	if (!stocked) {
		return {text: `${name}　架上空了`, canTake: false};
	}

	return survivor.meals >= BagSize ? {text: `${name}　背包滿了`, canTake: false} : {text: name, canTake: true};
}
