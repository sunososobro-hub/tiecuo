import {describeArms, findArm, takeArm, Arms, homeMove, useHomeWithArms, findHardware} from "./arms";
import {createStash} from "./stash";
import {createSurvivor} from "./hunger";
import {createHealth} from "./health";
import {createSupplyLedger, getSupplies, takeSupplies} from "./supplies";

const site = {building: {id: 12345, area: 80, levels: 3}};

describe('arms found in homes', () => {
	it('takes from the book, up to what one can carry', () => {
		const ledger = createSupplyLedger();
		const arms: Arms = {};
		const before = getSupplies(ledger, site);

		for (let i = 0; i < 5; i++) {
			takeArm(arms, createSurvivor(), ledger, site);
		}

		const after = getSupplies(ledger, site);
		const taken = before.knife + before.tool - after.knife - after.tool;

		// one of each at most (#271)
		expect(taken).toBe(Math.min(1, before.knife) + Math.min(1, before.tool));
		expect((arms.knife ?? 0) + (arms.tool ?? 0)).toBe(taken);
		expect(findArm(arms, createSurvivor(), ledger, site)).toBeNull();
		expect(describeArms(arms)).toContain('菜刀');
	});

	it('are not offered twice (#271)', () => {
		const ledger = createSupplyLedger();
		const survivor = createSurvivor();

		expect(findArm({}, survivor, ledger, site)?.kind).toBe('knife');
		expect(findArm({knife: 1}, survivor, ledger, site)?.kind).not.toBe('knife');
		expect(findArm({knife: 0}, survivor, ledger, site)?.kind).toBe('knife');
	});

	it('are put down at home, with the food carried and without taking any back', () => {
		const stash = {...createStash(), meals: 3};
		const survivor = createSurvivor();
		const arms: Arms = {knife: 1, tool: 1};
		const stored: Arms = {};
		survivor.meals = 0;

		useHomeWithArms(stash, survivor, createHealth(), arms, stored);

		expect(stash.meals).toBe(3);
		expect(survivor.meals).toBe(0);
		expect(describeArms(arms)).toBe('');
		expect(describeArms(stored)).toBe('菜刀 1、工具 1');
		expect(homeMove(stash, survivor, createHealth(), arms)?.label).toBe('拿回物資');

		survivor.meals = 2;
		useHomeWithArms(stash, survivor, createHealth(), {knife: 1}, stored);

		expect(stash.meals).toBe(5);
		expect(stored.knife).toBe(2);
		expect(homeMove(createStash(), {...survivor, food: 0}, createHealth(), {knife: 1})).toBeNull();
	});

	it('come from a hardware shop within reach, until its shelves are bare', () => {
		const ledger = createSupplyLedger();
		const place = {kind: 'hardware' as const, shop: 'hardware' as const, lat: 24.9137, lon: 121.1457, id: 7, osmType: 0};
		const shop = findHardware([place], ledger, place.lat, place.lon, 25);
		const arms: Arms = {};

		expect(shop).not.toBeNull();
		expect(findHardware([place], ledger, place.lat + 0.001, place.lon, 25)).toBeNull();

		takeArm(arms, createSurvivor(), ledger, shop);
		expect(arms.knife).toBe(1);

		takeSupplies(ledger, shop, 'knife', 1e9);
		takeSupplies(ledger, shop, 'tool', 1e9);
		expect(findHardware([place], ledger, place.lat, place.lon, 25)).toBeNull();
	});

	it('gives nothing to the dead', () => {
		expect(findArm({}, {...createSurvivor(), food: 0}, createSupplyLedger(), site)).toBeNull();
	});
});
