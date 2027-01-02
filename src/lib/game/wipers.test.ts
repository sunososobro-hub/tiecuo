import {getWiperReach, turnWipers} from "~/lib/game/wipers";

describe('wipers', () => {
	it('stay parked in the dry', () => {
		expect(turnWipers(0, 0, 1)).toBe(0);
		expect(getWiperReach(0)).toBe(0);
	});

	it('wipe faster in heavier rain', () => {
		expect(turnWipers(0, 1, 0.1)).toBeGreaterThan(turnWipers(0, 0.2, 0.1));
	});

	it('finish the stroke and park when the rain stops', () => {
		const half = turnWipers(0, 1, 0.45);

		expect(getWiperReach(half)).toBeCloseTo(1);
		expect(turnWipers(half, 0, 10)).toBe(1);
		expect(getWiperReach(1)).toBeCloseTo(0);
	});
});
