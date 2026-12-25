import {getStreetTrees} from "~/lib/tile-processing/tile3d/taiwan/streetTrees";

describe('Street trees', () => {
	const road = {points: <[number, number][]>[[0, 50], [200, 50]], halfWidth: 3, roadClass: 'residential', id: 1};

	it('should line a town road, off the road and clear of walls and poles', () => {
		const wall: [number, number][] = [[50, 52], [90, 52], [90, 62], [50, 62], [50, 52]];
		const pole = {x: 126, z: 53.8};
		const trees = getStreetTrees([road], [wall], [pole], 200);

		expect(trees.length).toBeGreaterThan(8);

		for (const {x, z} of trees) {
			expect(z).toBeCloseTo(53.8);
			expect(x < 48 || x > 92).toBe(true);
			expect(Math.abs(x - pole.x)).toBeGreaterThanOrEqual(2.5);
		}
	});

	it('should leave lanes and footpaths bare', () => {
		expect(getStreetTrees([{...road, halfWidth: 2}, {...road, roadClass: null}], [], [], 200)).toHaveLength(0);
	});
});
