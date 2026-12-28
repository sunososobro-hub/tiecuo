import {BagSize, describeOffer, findShop, takeGoods} from "./foraging";
import {createHealth, MaxMedicine} from "./health";
import {bagLoad, createSurvivor, passTime} from "./hunger";
import {createSupplyLedger, getSupplies, shopSite, SupplyKinds, takeSupplies} from "./supplies";
import {parsePlaces, Place} from "./survival";
import {Tuning} from "./tuning";

const lat = 24.9137;
const lon = 121.1457;
/** A shop `north` meters away */
const shop = (id: number, north: number, type: Place['shop'] = 'convenience'): Place => (
	{kind: type === 'pharmacy' ? 'medicine' : 'food', lat: lat + north / 111320, lon, id, osmType: 0, shop: type}
);

function empty(ledger: ReturnType<typeof createSupplyLedger>, place: Place): void {
	for (const kind of SupplyKinds) {
		takeSupplies(ledger, shopSite(place), kind, 1e9);
	}
}

test('a pharmacy and a grocery on the map are shops', () => {
	const places = parsePlaces({elements: [
		{lat, lon, tags: {amenity: 'pharmacy'}},
		{lat, lon, tags: {shop: 'grocery'}}
	]});

	expect(places.map(place => [place.kind, place.shop])).toEqual([['medicine', 'pharmacy'], ['food', 'grocery']]);
});

test('each thing from the nearest shop within reach that has it', () => {
	const ledger = createSupplyLedger();

	expect(findShop([shop(1, 60), shop(2, 5, 'police')], ledger, lat, lon)).toBeNull();

	const offer = findShop([shop(1, 20), shop(2, 10, 'grocery'), shop(3, 15, 'pharmacy')], ledger, lat, lon);

	expect(offer.from.food.id).toBe(2);
	expect(offer.from.water.id).toBe(2);
	expect(offer.from.medicine.id).toBe(3);
	expect(offer.name).toBe('雜貨店、藥局');
});

test('while the shops are open a portion costs money and leaves the book', () => {
	const ledger = createSupplyLedger();
	const survivor = createSurvivor();
	const health = createHealth();
	const pharmacy = shop(1, 5, 'pharmacy');
	const before = getSupplies(ledger, shopSite(pharmacy)).medicine;
	const offer = findShop([pharmacy], ledger, lat, lon);

	expect(takeGoods(ledger, offer, survivor, health, 'food', true)).toBe(false);
	expect(takeGoods(ledger, offer, survivor, health, 'medicine', true)).toBe(true);
	expect(health.medicine).toBe(1);
	expect(survivor.money).toBe(Tuning.game.startMoney - 150);
	expect(getSupplies(ledger, shopSite(pharmacy)).medicine).toBe(before - 1);

	survivor.money = 100;
	expect(takeGoods(ledger, offer, survivor, health, 'medicine', true)).toBe(false);
	expect(describeOffer(offer, survivor, health, true)).toEqual({text: '藥局　背包 3/6　錢 $100', buttons: []});
});

test('afterwards nothing costs, but the bag has an end for everything together', () => {
	const ledger = createSupplyLedger();
	const survivor = createSurvivor();
	const health = createHealth();
	const offer = findShop([shop(1, 5), shop(2, 8, 'pharmacy')], ledger, lat, lon);
	survivor.money = 0;

	expect(describeOffer(offer, survivor, health, false).buttons.map(b => b.label)).toEqual(['拿乾糧', '拿水', '拿藥']);

	for (let i = 0; i < BagSize; i++) {
		takeGoods(ledger, offer, survivor, health, i % 2 ? 'water' : 'medicine', false);
	}

	expect(bagLoad(survivor, health.medicine)).toBe(BagSize);
	expect(survivor.meals).toBe(Tuning.game.startMeals);
	expect(takeGoods(ledger, offer, survivor, health, 'food', false)).toBe(false);
	expect(describeOffer(offer, survivor, health, false).buttons).toEqual([]);
});

test('an empty shop gives nothing', () => {
	const ledger = createSupplyLedger();
	const near = shop(1, 5);
	empty(ledger, near);
	const offer = findShop([near], ledger, lat, lon);

	expect(offer.from).toEqual({});
	expect(describeOffer(offer, createSurvivor(), createHealth(), true)).toEqual({text: '便利商店　架上空了', buttons: []});
	expect(findShop([near, shop(2, 20)], ledger, lat, lon).from.food.id).toBe(2);
});

test('the dead take nothing', () => {
	const ledger = createSupplyLedger();
	const survivor = createSurvivor();
	const health = createHealth();
	passTime(survivor, 1000, 100);

	expect(takeGoods(ledger, findShop([shop(1, 5)], ledger, lat, lon), survivor, health, 'food', false)).toBe(false);
});

test('no more medicine than one can carry', () => {
	const ledger = createSupplyLedger();
	const survivor = createSurvivor();
	const health = createHealth();
	survivor.meals = 0;
	const offer = findShop([shop(1, 5, 'pharmacy')], ledger, lat, lon);

	for (let i = 0; i < BagSize; i++) {
		takeGoods(ledger, offer, survivor, health, 'medicine', false);
	}

	expect(health.medicine).toBe(MaxMedicine);
});

test('a market and a breakfast shop sell too', () => {
	const places = parsePlaces({elements: [
		{lat, lon, tags: {amenity: 'marketplace'}},
		{lat, lon, tags: {amenity: 'fast_food', cuisine: 'breakfast'}}
	]});

	expect(places.map(place => [place.kind, place.shop])).toEqual([['food', 'market'], ['food', 'breakfast']]);
	expect(findShop(places, createSupplyLedger(), lat, lon).name).toContain('菜市場');
});
