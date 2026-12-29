import {AverageHouseholdSize} from "./households";
import {
	createSupplyLedger,
	formatArms,
	formatFood,
	getInitialSupplies,
	getSupplies,
	getTaiwanInitialSupplies,
	getTaiwanSupplies,
	setDaysSheltered,
	ShopStock,
	Site,
	SupplyKinds,
	TaiwanHouseholds,
	takeSupplies,
	totalFood
} from "./supplies";

const home: Site = {building: {id: 123456789, area: 80, levels: 3}};
const shop: Site = {shop: 'convenience', id: 123456789};

describe('supplies', () => {
	test('the same seed gives the same stock, another seed other stock', () => {
		expect(getInitialSupplies(home, 7)).toEqual(getInitialSupplies(home, 7));
		expect(getInitialSupplies(shop, 7)).toEqual(getInitialSupplies(shop, 7));
		expect(getInitialSupplies(shop, 7)).not.toEqual(getInitialSupplies(shop, 8));
	});

	test('shop stock stays in its range and follows the shop type', () => {
		for (let id = 1; id <= 200; id++) {
			const stock = getInitialSupplies({shop: 'police', id});

			for (const kind of SupplyKinds) {
				const [min, max] = ShopStock.police[kind] ?? [0, 0];
				expect(stock[kind]).toBeGreaterThanOrEqual(min);
				expect(stock[kind]).toBeLessThanOrEqual(max);
			}
		}
	});

	test('a building nobody lives in has nothing', () => {
		expect(totalFood(getInitialSupplies({building: {id: 1, area: 10, levels: 1}}))).toBe(0);
	});

	test('taking lowers the site and Taiwan, and never more than there is', () => {
		const ledger = createSupplyLedger(3);
		const before = getSupplies(ledger, shop).drink;

		expect(takeSupplies(ledger, shop, 'drink', 10)).toBe(10);
		expect(takeSupplies(ledger, shop, 'drink', 1e9)).toBe(before - 10);
		expect(takeSupplies(ledger, shop, 'drink', 5)).toBe(0);
		expect(getSupplies(ledger, shop).drink).toBe(0);
		expect(getTaiwanSupplies(ledger).drink).toBe(getTaiwanInitialSupplies().drink - before);
		expect(getSupplies(ledger, home).drink).toBe(getInitialSupplies(home, 3).drink);
	});

	test('stock can not be added back', () => {
		const ledger = createSupplyLedger();

		for (const amount of [-5, 0, 0.5, NaN]) {
			expect(takeSupplies(ledger, shop, 'meal', amount)).toBe(0);
		}

		expect(ledger.taken).toEqual({});
	});

	test('a saved book reads the same', () => {
		const ledger = createSupplyLedger(5);
		takeSupplies(ledger, home, 'meal', 3);
		const loaded = JSON.parse(JSON.stringify(ledger));

		expect(getSupplies(loaded, home)).toEqual(getSupplies(ledger, home));
		expect(getTaiwanSupplies(loaded)).toEqual(getTaiwanSupplies(ledger));
	});

	test('the national estimate matches what the homes really draw', () => {
		let meals = 0;

		for (let id = 1; id <= 5000; id++) {
			meals += getInitialSupplies({building: {id, area: 80, levels: 3}}).meal;
		}

		// 估：透天平均 1.1 戶，每人主食平均 5 人天
		expect(meals / 5000 / (1.1 * AverageHouseholdSize * 5)).toBeCloseTo(1, 1);
		expect(totalFood(getTaiwanInitialSupplies())).toBeGreaterThan(TaiwanHouseholds * AverageHouseholdSize * 5);
	});

	test('shows the food of all Taiwan in one short line', () => {
		expect(formatFood(getTaiwanSupplies(createSupplyLedger()))).toMatch(/^約 \d\.\d\d 億人天$/);
	});

	test('guns and rounds are short lines, and go down when taken', () => {
		const ledger = createSupplyLedger();
		expect(formatArms(getTaiwanSupplies(ledger))).toMatch(/^槍約 \d+ 萬・彈約 \d+ 萬$/);

		const barracks: Site = {shop: 'military', id: 1};
		takeSupplies(ledger, barracks, 'ammo', 90000);
		expect(getTaiwanSupplies(ledger).ammo).toBeLessThan(getTaiwanSupplies(createSupplyLedger()).ammo);
	});

	test('sheltering homes eat their own stock, shops keep theirs', () => {
		const ledger = createSupplyLedger(5);
		const shop = {shop: 'convenience' as const, id: 1};
		const before = totalFood(getSupplies(ledger, home));
		const shopBefore = getSupplies(ledger, shop);
		const allBefore = totalFood(getTaiwanSupplies(ledger));

		setDaysSheltered(ledger, 1);
		const after = totalFood(getSupplies(ledger, home));
		expect(after).toBeLessThan(before);
		expect(getSupplies(ledger, shop)).toEqual(shopBefore);
		expect(allBefore - totalFood(getTaiwanSupplies(ledger))).toBe(Math.floor(TaiwanHouseholds * AverageHouseholdSize));

		// nothing comes back
		setDaysSheltered(ledger, 0);
		expect(totalFood(getSupplies(ledger, home))).toBe(after);

		setDaysSheltered(ledger, 1000);
		expect(totalFood(getSupplies(ledger, home))).toBe(0);
		expect(totalFood(getTaiwanSupplies(ledger))).toBeGreaterThan(0);
	});
});
