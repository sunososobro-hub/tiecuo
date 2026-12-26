import {BagSize, describeOffer, findShop, MealPrice, takeFood} from "./foraging";
import {createSurvivor, passTime, StartMeals} from "./hunger";
import {createSupplyLedger, FoodKinds, getSupplies, shopSite, takeSupplies, totalFood} from "./supplies";
import {Place} from "./survival";

const lat = 24.9137;
const lon = 121.1457;
/** A shop `north` meters away */
const shop = (id: number, north: number, type: Place['shop'] = 'convenience'): Place => (
	{kind: 'food', lat: lat + north / 111320, lon, id, osmType: 0, shop: type}
);

function empty(ledger: ReturnType<typeof createSupplyLedger>, place: Place): void {
	for (const kind of FoodKinds) {
		takeSupplies(ledger, shopSite(place), kind, 1e9);
	}
}

test('only a food shop within reach offers something, the nearest first', () => {
	const ledger = createSupplyLedger();

	expect(findShop([shop(1, 60), shop(2, 5, 'police'), {...shop(3, 5), shop: undefined}], ledger, lat, lon)).toBeNull();
	expect(findShop([shop(1, 20), shop(2, 10, 'supermarket')], ledger, lat, lon)).toMatchObject({place: {id: 2}, name: '超市'});
});

test('what goes into the bag leaves the book, and the bag has an end', () => {
	const ledger = createSupplyLedger();
	const survivor = createSurvivor();
	const place = shop(1, 5);
	const before = totalFood(getSupplies(ledger, shopSite(place)));
	const offer = findShop([place], ledger, lat, lon);

	expect(describeOffer(offer, survivor)).toEqual({text: '便利商店　一份 150 元（剩 1500 元）', canTake: true});
	expect(takeFood(ledger, offer, survivor)).toBe(BagSize - StartMeals);
	expect(survivor.meals).toBe(BagSize);
	expect(totalFood(getSupplies(ledger, shopSite(place)))).toBe(before - BagSize + StartMeals);
	expect(takeFood(ledger, offer, survivor)).toBe(0);
	expect(describeOffer(offer, survivor).canTake).toBe(false);
});

test('an empty shop gives nothing, and one with food is preferred', () => {
	const ledger = createSupplyLedger();
	const survivor = createSurvivor();
	const near = shop(1, 5);
	empty(ledger, near);
	const offer = findShop([near], ledger, lat, lon);

	expect(offer.stocked).toBe(false);
	expect(takeFood(ledger, offer, survivor)).toBe(0);
	expect(describeOffer(offer, survivor)).toEqual({text: '便利商店　架上空了', canTake: false});
	expect(findShop([near, shop(2, 20)], ledger, lat, lon).place.id).toBe(2);
});

test('the dead take nothing', () => {
	const ledger = createSupplyLedger();
	const survivor = createSurvivor();
	passTime(survivor, 1000, 100);

	expect(takeFood(ledger, findShop([shop(1, 5)], ledger, lat, lon), survivor)).toBe(0);
});

test('the money runs out before the bag does', () => {
	const ledger = createSupplyLedger();
	const survivor = {...createSurvivor(), money: MealPrice + 10};
	const offer = findShop([shop(1, 5)], ledger, lat, lon);

	expect(takeFood(ledger, offer, survivor)).toBe(1);
	expect(survivor.money).toBe(10);
	expect(describeOffer(offer, survivor)).toEqual({text: '便利商店　錢不夠（剩 10 元）', canTake: false});
});
