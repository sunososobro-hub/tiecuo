import {getFlowerPots} from "~/lib/tile-processing/tile3d/taiwan/pots";

describe('Flower pots', () => {
	it('should stand only by walls that face a road, off the road and out of buildings', () => {
		const houses = Array.from({length: 60}, (_, i): [number, number][] => {
			const x = i * 8 + 2;

			return [[x, 10], [x + 6, 10], [x + 6, 18], [x, 18], [x, 10]];
		});
		const pots = getFlowerPots(houses, [{points: [[0, 5], [500, 5]], halfWidth: 3}], 500);

		expect(pots.length).toBeGreaterThan(8);

		for (const {z, rotation} of pots) {
			expect(z).toBeCloseTo(9.55);
			expect(Math.cos(rotation)).toBeCloseTo(-1);
		}

		expect(getFlowerPots(houses, [], 500)).toHaveLength(0);
	});
});
