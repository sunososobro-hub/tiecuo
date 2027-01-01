import {fromTemple, TempleConfig, TemplePose, toTemple} from "./temple";

describe('the temple of the island', () => {
	it('lies as the island does, its front to the south', () => {
		const front = fromTemple(0, 10);
		const right = fromTemple(10, 0);

		// of the map x is the north, z the east
		expect(front.x).toBeLessThan(TemplePose.x - 9);
		expect(front.z).toBeCloseTo(TemplePose.z);
		expect(right.z).toBeGreaterThan(TemplePose.z + 9);
		expect(toTemple(front.x, front.z).z).toBeCloseTo(10);
	});

	it('places only what it has', () => {
		for (const {item} of TempleConfig.place) {
			expect(TempleConfig.files[item]).toBeDefined();
		}
	});
});
