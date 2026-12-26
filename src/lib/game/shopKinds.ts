import {getStoreFront} from "./storeFronts";

// Which building of the library stands where the map says there is a shop, a bank, a police station (#243).
// A kind with several models always gives one place the same one, by its number on the map

/** Sizes of a model in meters, seen from its front: x to the side, z towards the street */
export interface ShopBody {
	/** Half the width of the house itself */
	half: number;
	/** Half the width with the pavement it stands on */
	platform: number;
	back: number;
	/** The outermost piece that belongs to the front of the house: goes flush with the wall it is put in */
	front: number;
	/** Where the pavement before it ends */
	edge: number;
	/** Up to the top of the front, without what stands on the roof */
	top: number;
	/** Its main wall, behind porch and signs: a building it is put in goes on right behind it, from `solid` up */
	wall: number;
	solid: number;
}

export interface ShopKind {
	/** Names in tools/models.mjs */
	models: string[];
	body: ShopBody;
	/** 'wall': may be put into the ground floor of a bigger building. 'own': takes the place of its building. 'open': stands in the open only */
	stands: 'wall' | 'own' | 'open';
}

const small = (front: number, top: number, wall: number, solid: number, half: number = 3.45): ShopBody => (
	{half, platform: 3.6, back: -2.65, front, edge: 2.8, top, wall, solid}
);

/** In the order in which they pick their spot */
export const ShopKinds = {
	trainStation: {models: ['trainStation'], stands: 'own', body: {half: 6.6, platform: 7.2, back: -3.6, front: 1, edge: 4.6, top: 7.9, wall: 0.5, solid: 0}},
	metroEntrance: {models: ['metroEntrance'], stands: 'open', body: {half: 2.7, platform: 3.2, back: -3.8, front: 3.8, edge: 3.8, top: 4.4, wall: -3.8, solid: 0}},
	fireStation: {models: ['fireStation'], stands: 'own', body: {half: 4.95, platform: 5.8, back: -3.65, front: 1, edge: 4.7, top: 6.9, wall: 0.7, solid: 0}},
	policeStation: {models: ['policeStation'], stands: 'own', body: {half: 4.65, platform: 5.5, back: -3.45, front: 0.95, edge: 4.4, top: 6.4, wall: 0.5, solid: 0}},
	gasStation: {models: ['gasStation'], stands: 'open', body: {half: 9, platform: 9, back: -7, front: 7, edge: 7, top: 8.5, wall: -7, solid: 0}},
	hypermarket: {models: ['hypermarket'], stands: 'own', body: {half: 14, platform: 15.5, back: -13, front: 1.8, edge: 13, top: 9.5, wall: 0.7, solid: 0}},
	supermarket: {models: ['supermarket'], stands: 'wall', body: {half: 6.2, platform: 6.7, back: -4.6, front: 2.1, edge: 4.4, top: 5.3, wall: 1.7, solid: 4.7}},
	postOffice: {models: ['postOffice'], stands: 'wall', body: small(2.1, 5.3, 0.85, 0, 3.35)},
	bank: {models: ['bank'], stands: 'wall', body: {half: 4.25, platform: 4.6, back: -3.2, front: 2.4, edge: 3.8, top: 6.2, wall: 1.2, solid: 0}},
	convenience: {
		models: ['storeFrontAGemini', 'storeFrontBGemini'], stands: 'wall',
		body: {half: 3.95, platform: 4.3, back: -4, front: 1.2, edge: 2.95, top: 4.5, wall: -0.1, solid: 0}
	},
	fastFood: {models: ['fastFoodShop'], stands: 'wall', body: small(1.1, 7.1, 0.9, 0, 3.35)},
	breakfast: {models: ['breakfastShop'], stands: 'wall', body: small(1.7, 5.2, 1.05, 4.3)},
	drinks: {models: ['drinkShop'], stands: 'wall', body: small(1.7, 5.2, 1.05, 4.3)},
	coffee: {models: ['coffeeShop'], stands: 'wall', body: small(1.7, 5.5, 1.05, 4.3)},
	eatery: {models: ['hotPotEatery'], stands: 'wall', body: small(1.8, 5.1, 1.5, 3.8)},
	retail: {models: ['retailShop'], stands: 'wall', body: small(2.4, 4.3, 0.8, 0)}
} satisfies Record<string, ShopKind>;

export type ShopKindName = keyof typeof ShopKinds;

export const ShopOrder = Object.keys(ShopKinds) as ShopKindName[];

/** What is for sale there can stand on the shelves of the model. Repair shops, hairdressers and the like have no building yet */
const RetailShops = new Set([
	'bag', 'bakery', 'baby_goods', 'books', 'boutique', 'chemist', 'clothes', 'computer', 'confectionery', 'cosmetics', 'craft', 'curtain',
	'department_store', 'doityourself', 'electronics', 'fabric', 'fashion_accessories', 'florist', 'furniture', 'general', 'gift', 'greengrocer',
	'grocery', 'hardware', 'health_food', 'hifi', 'houseware', 'interior_decoration', 'jewelry', 'kiosk', 'medical_supply', 'mobile_phone',
	'music', 'musical_instrument', 'optician', 'outdoor', 'paint', 'pastry', 'perfumery', 'pet', 'photo', 'shoes', 'sports', 'stationery',
	'toys', 'variety_store', 'video_games', 'watches'
]);

/** Only to tell a big store from the supermarket round the corner; the models carry no names */
const HypermarketNames = /大潤發|rt-?mart|愛買|好市多|costco|家樂福(?!.*(便利|超市|market))/i;
const MetroStations = ['subway', 'light_rail', 'monorail'];

export function getShopKind(tags: Record<string, string>): ShopKindName | null {
	const {amenity, shop, railway} = tags;
	const cuisine = tags.cuisine ?? '';
	const names = [tags.name, tags['name:en'], tags.brand, tags['brand:en']].join(' ');

	if (railway === 'station' || railway === 'halt') {
		return MetroStations.includes(tags.station) ? null : 'trainStation';
	}

	if (railway === 'subway_entrance') {
		return 'metroEntrance';
	}

	if (shop === 'wholesale' || (shop === 'supermarket' || shop === 'department_store') && HypermarketNames.test(names)) {
		return 'hypermarket';
	}

	if (shop === 'supermarket' || shop === 'convenience') {
		return shop;
	}

	if (['beverages', 'tea', 'bubble_tea', 'juice'].includes(shop) || /bubble_tea|juice|(^|;)tea(;|$)/.test(cuisine)) {
		return 'drinks';
	}

	if (/breakfast/.test(cuisine)) {
		return 'breakfast';
	}

	if (shop === 'coffee' || amenity === 'cafe') {
		return 'coffee';
	}

	switch (amenity) {
		case 'fast_food': return 'fastFood';
		case 'restaurant':
		case 'food_court': return 'eatery';
		case 'fuel': return 'gasStation';
		case 'post_office': return 'postOffice';
		case 'bank': return 'bank';
		case 'police': return 'policeStation';
		case 'fire_station': return 'fireStation';
		case 'pharmacy': return 'retail';
	}

	return RetailShops.has(shop) ? 'retail' : null;
}

/** @param id its number on the map */
export function getShopModel(kind: ShopKindName, tags: Record<string, string>, id: number): string {
	const {models} = ShopKinds[kind];

	return kind === 'convenience' ? models[getStoreFront(tags, id) === 'a' ? 0 : 1] : models[id % models.length];
}
