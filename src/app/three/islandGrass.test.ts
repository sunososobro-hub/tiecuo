import {getGrowth} from './grassLand';
import {getLush, getSlopeShare, IslandGrass} from './islandGrass';

jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));

const slopes = Array.from({length: 45}, (_, i) => i / 20);

describe('grass on the slopes of the island (#1455)', () => {
	it('gets sparser and shorter the steeper it is, and ends before a wall', () => {
		const shares = slopes.map(slope => getSlopeShare(slope));

		for (let i = 1; i < shares.length; i++) {
			expect(shares[i].density).toBeLessThanOrEqual(shares[i - 1].density);
			expect(shares[i].scale).toBeLessThanOrEqual(shares[i - 1].scale);
		}

		expect(shares[0]).toEqual({density: 1, scale: 1});
		expect(getSlopeShare(IslandGrass.slope[1]).density).toBe(0);
		expect(getSlopeShare(IslandGrass.slope[1]).scale).toBeCloseTo(IslandGrass.short);
	});

	// beside the old street it rises 0.3 to 0.6 meters per meter: there the grass of the map ends, which left it a plain green
	it('stands on both sides of the old street', () => {
		for (const slope of [0.3, 0.45, 0.6]) {
			expect(getSlopeShare(slope).density).toBeGreaterThan(0.85);
		}

		expect(getSlopeShare(1).density).toBeGreaterThan(0.4);
	});

	it('leaves level land as it is everywhere', () => {
		expect(getLush(0)).toBe(0);
		expect(getLush(0.5)).toBe(IslandGrass.lush);
	});

	it('is greener on a slope, in every place, and where nobody says so nothing changes', () => {
		for (let i = 0; i < 200; i++) {
			const [x, z] = [i * 3.7 + 0.3, i * -1.9 + 40.2];
			const level = getGrowth(x, z, -1, 0, () => false);
			const slope = getGrowth(x, z, -1, 0, () => false, 0, getLush(0.5));

			expect(slope.density).toBeGreaterThanOrEqual(level.density);
			expect(slope.density).toBeLessThanOrEqual(1);
			expect(getGrowth(x, z, -1, 0, () => false, 0, 0)).toEqual(level);
		}
	});
});
