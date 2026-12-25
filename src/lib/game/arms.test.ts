import {describeArms, findArm, MaxCarried, takeArm, Arms} from "./arms";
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

	it('gives nothing to the dead', () => {
		expect(findArm({}, {...createSurvivor(), food: 0}, createSupplyLedger(), site)).toBeNull();
	});
});
