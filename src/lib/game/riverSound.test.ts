import {getNearestWater, getRiverVolume} from "./riverSound";

/** A river from x = 20 on */
const isWet = (x: number): boolean => x >= 20;

describe('river sound', () => {
	it('finds how near the water is', () => {
		expect(getNearestWater(isWet, 25, 0, 1)).toBe(0);
		expect(getNearestWater(isWet, 14, 0, 1)).toBe(6);
		expect(getNearestWater(isWet, -10, 0, 1)).toBe(30);
		expect(getNearestWater(isWet, -30, 0, 1)).toBeNull();
	});

	it('counts metres, not map units', () => {
		expect(getNearestWater(isWet, 8, 0, 2)).toBe(6);
	});

	it('grows louder towards the bank', () => {
		const volumes = [null, 40, 22, 10, 0].map(getRiverVolume);

		expect(volumes[0]).toBe(0);
		expect(volumes[4]).toBe(1);
		expect([...volumes].sort((a, b) => a - b)).toEqual(volumes);
		expect(volumes[1]).toBeGreaterThan(0);
	});
});
