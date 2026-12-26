import Vec2 from "~/lib/math/Vec2";
import Tile3DMultipolygon from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import Tile3DRing, {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import {getForestTextureIdFromType, getTreeTextureIdFromType} from "~/lib/tile-processing/tile3d/utils";

// Roofs only, and it wants a browser
jest.mock('straight-skeleton', () => ({}));

describe('Forests', () => {
	it('should have no banyan, which trees mapped one by one may still be', () => {
		expect(getForestTextureIdFromType('genericBroadleaved')).toEqual([0, 0, 2, 2]);
		expect(getForestTextureIdFromType('genericNeedleleaved')).toEqual([1]);
		expect(getTreeTextureIdFromType('genericBroadleaved')).toContain(3);
	});

	it('should spread the trees over the whole cell, one in each', () => {
		const wood = new Tile3DMultipolygon();
		wood.addRing(new Tile3DRing(
			Tile3DRingType.Outer,
			[[0, 0], [600, 0], [600, 600], [0, 600], [0, 0]].map(([x, y]) => new Vec2(x, y))
		));

		const points = wood.populateWithPoints(40, 600);
		const inCell = points.map(p => p.x % 15 / 15);

		expect(points.length).toBeGreaterThan(1550);
		expect(points.length).toBeLessThan(1750);

		// A fifth of the cell on each side: a fifth of the trees, where there used to be none
		expect(inCell.filter(v => v < 0.2).length / points.length).toBeGreaterThan(0.15);
		expect(inCell.filter(v => v > 0.8).length / points.length).toBeGreaterThan(0.15);
	});
});
