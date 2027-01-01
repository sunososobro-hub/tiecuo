import {getTempleCenter, getTempleStep, getTempleWalls, levelForTemple, TempleConfig} from "./temple";

describe('the temple of the island', () => {
	it('lies on level ground, and leaves the land far from it', () => {
		const center = getTempleCenter();

		expect(levelForTemple(center.x, center.z, 9)).toBeCloseTo(TempleConfig.site.level);
		expect(levelForTemple(center.x + 500, center.z, 9)).toBe(9);
	});

	it('has a platform with steps in front', () => {
		const {y, z1, stepDepth, steps} = TempleConfig.floor;

		expect(getTempleStep(0, 0)).toBe(y);
		expect(getTempleStep(0, z1 + stepDepth / 2)).toBeCloseTo(y * 2 / 3);
		expect(getTempleStep(0, z1 + stepDepth * (steps - 0.5))).toBeNull();
		expect(getTempleStep(30, 0)).toBeNull();
	});

	it('places only what it has', () => {
		for (const {item} of TempleConfig.place) {
			expect(TempleConfig.files[item]).toBeDefined();
		}

		expect(getTempleWalls(0, 1).length % 18).toBe(0);
	});
});
