import {getWeeds} from "~/lib/tile-processing/tile3d/taiwan/weeds";

describe('Weeds', () => {
	const road = {points: <[number, number][]>[[0, 50], [100, 50]], halfWidth: 3};
	const house: [number, number][] = [[20, 60], [60, 60], [60, 90], [20, 90], [20, 60]];
	const pole = {x: 80, z: 20};

	it('should grow only on empty ground', () => {
		const weeds = getWeeds(() => true, [road], [house], [pole], 100, 7);

		expect(weeds.length).toBeGreaterThan(30);

		for (const {x, z, scale} of weeds) {
			expect(Math.abs(z - 50)).toBeGreaterThanOrEqual(4.2);
			expect(x > 18.8 && x < 61.2 && z > 58.8 && z < 91.2).toBe(false);
			expect(Math.hypot(x - pole.x, z - pole.z)).toBeGreaterThanOrEqual(1.5);
			expect(scale).toBeLessThanOrEqual(0.3);
		}
	});

	it('should stay where wanted and give the same result again', () => {
		const wanted = (x: number): boolean => x < 40;
		const weeds = getWeeds(wanted, [], [], [], 100, 7);

		expect(weeds.every(({x}) => x < 40)).toBe(true);
		expect(getWeeds(wanted, [], [], [], 100, 7)).toEqual(weeds);
	});
});
