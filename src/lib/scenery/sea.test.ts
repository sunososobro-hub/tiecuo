import {getSeaCells, getSeaDepth, readSeaCells, SeaDepth} from "~/lib/scenery/sea";
import {offIslandSearch, wantsIsland} from "~/lib/scenery/island";

const profile = [[0, 0.3], [10, 2], [100, 12]];

describe('the sea one snorkels in (#1208)', () => {
	it('keeps only the water that is all sea, cell by cell', () => {
		const cells = getSeaCells((x: number) => x > 320 ? 1 : x > 160 ? 0.5 : 0, 640);

		expect(readSeaCells(cells, 400, 10, 640)).toBe(true);
		expect(readSeaCells(cells, 200, 10, 640)).toBe(false);
		expect(getSeaCells(() => 0.9, 640)).toBe(null);
	});

	it('gets deeper from the shore, and faster under a steep one', () => {
		expect(getSeaDepth(0, profile)).toBe(0.3);
		expect(getSeaDepth(55, profile)).toBeCloseTo(7);
		expect(getSeaDepth(Infinity, profile)).toBe(12);

		// land west of x = 0, sea east of it
		const at = (height: number): SeaDepth => {
			const depth = new SeaDepth({isSea: (x): boolean => x > 0, getLand: (): number => height}, profile);

			depth.follow(0, 0, 1, 0);
			return depth;
		};

		expect(at(0).depthAt(40, 0)).toBeCloseTo(getSeaDepth(40, profile), 0);
		expect(at(100).depthAt(40, 0)).toBeCloseTo(getSeaDepth(80, profile), 0);
		expect(at(0).depthAt(-40, 0)).toBeCloseTo(0.3);
	});

	it('looks again at what was not loaded', () => {
		let isLoaded = false;
		const depth = new SeaDepth({isSea: (x): boolean | null => x > 0 ? true : isLoaded ? false : null, getLand: (): number => 0}, profile);

		depth.follow(0, 0, 1, 0);
		expect(depth.depthAt(8, 0)).toBe(12);
		isLoaded = true;
		depth.follow(0, 0, 1, 2000);
		expect(depth.depthAt(8, 0)).toBeLessThan(3);
	});

	it('is that of the scenery, by its old address too, and is left again by the other games', () => {
		expect(wantsIsland('?mode=dive&nostats=1')).toBe(true);
		expect(offIslandSearch('?mode=dive&nostats=1')).toBe('?nostats=1');
	});
});
