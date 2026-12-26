import {findLeft, findPharmacy, takeLeft, takeMedicine} from "./foraging";
import {createHealth, hurt, treat} from "./health";
import {createSurvivor} from "./hunger";
import {createSupplyLedger, getSupplies, isEmptyHome, setDaysSheltered, totalFood} from "./supplies";
import {parsePlaces} from "./survival";

const buildings = Array.from({length: 200}, (_, id) => ({id, type: 1, levels: 3, area: 80}));

it('medicine heals a cut and only holds a bite back', () => {
	const health = createHealth();
	health.medicine = 2;
	hurt(health, 'cut', 100);
	expect(treat(health, 100)).toBe(true);
	expect(health.wound).toBe('none');
	expect(treat(health, 100)).toBe(false);
	hurt(health, 'bite', 100);
	treat(health, 100);
	expect(health.wound).toBe('bite');
	expect(health.left).toBe(300);
});

it('about three homes in ten are empty, and only those can be turned over', () => {
	const empty = buildings.filter(building => isEmptyHome(building));
	expect(empty.length).toBeGreaterThan(30);
	expect(empty.length).toBeLessThan(90);

	const lived = buildings.find(building => !isEmptyHome(building));
	const survivor = createSurvivor();
	survivor.meals = 0;
	expect(findLeft(createSupplyLedger(), lived, survivor, createHealth())).toBeNull();

	const ledger = createSupplyLedger();
	setDaysSheltered(ledger, 1000);
	// nobody has been eating there
	expect(totalFood(getSupplies(ledger, {building: empty[0]}))).toBeGreaterThan(0);
	takeLeft(ledger, empty[0], survivor, createHealth());
	expect(survivor.meals).toBeGreaterThan(0);
});

it('a pharmacy on the map gives medicine until the bag is full', () => {
	const places = parsePlaces({elements: [{type: 'node', id: 5, lat: 24, lon: 121, tags: {amenity: 'pharmacy'}}]});
	const ledger = createSupplyLedger();
	const pharmacy = findPharmacy(places, ledger, 24, 121);
	const health = createHealth();

	expect(takeMedicine(ledger, {shop: pharmacy.shop, id: pharmacy.id, osmType: pharmacy.osmType}, health)).toBe(4);
	expect(health.medicine).toBe(4);
});
