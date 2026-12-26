import {describeArms, findArm, MaxCarried, takeArm, Arms, homeMove, useHomeWithArms} from "./arms";
import {createStash} from "./stash";
import {createSurvivor} from "./hunger";
import {createSupplyLedger, getSupplies} from "./supplies";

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

		expect(taken).toBe(Math.min(MaxCarried, before.knife + before.tool));
		expect((arms.knife ?? 0) + (arms.tool ?? 0)).toBe(taken);
		expect(findArm(arms, createSurvivor(), ledger, site)).toBeNull();
		expect(describeArms(arms)).toContain('菜刀');
	});

	it('are put down at home, with the food carried and without taking any back', () => {
		const stash = {...createStash(), meals: 3};
		const survivor = createSurvivor();
		const arms: Arms = {knife: 1, tool: 1};
		const stored: Arms = {};
		survivor.meals = 0;

		useHomeWithArms(stash, survivor, arms, stored);

		expect(stash.meals).toBe(3);
		expect(survivor.meals).toBe(0);
		expect(describeArms(arms)).toBe('');
		expect(describeArms(stored)).toBe('菜刀 1、工具 1');
		expect(homeMove(stash, survivor, arms)?.label).toBe('拿回物資');

		survivor.meals = 2;
		useHomeWithArms(stash, survivor, {knife: 1}, stored);

		expect(stash.meals).toBe(5);
		expect(stored.knife).toBe(2);
		expect(homeMove(createStash(), {...survivor, food: 0}, {knife: 1})).toBeNull();
	});

	it('gives nothing to the dead', () => {
		expect(findArm({}, {...createSurvivor(), food: 0}, createSupplyLedger(), site)).toBeNull();
	});
});
