import Vec2 from "~/lib/math/Vec2";
import {getBankThings, suitsBank} from "~/lib/tile-processing/tile3d/taiwan/banks";

const line = [new Vec2(0, 100), new Vec2(250, 100), new Vec2(600, 100)];

describe('Banks', () => {
	it('should lay boulders and taro along a stream, inside the tile, the same every time', () => {
		const things = getBankThings(5, line, 2, 1, 611);

		expect(things.filter(t => t.type === 'riverRocks').length).toBeGreaterThan(10);
		expect(things.filter(t => t.type === 'giantTaro').length).toBeGreaterThan(10);
		expect(getBankThings(5, line, 2, 1, 611)).toEqual(things);

		for (const {type, x, y} of things) {
			const off = Math.abs(y - 100);

			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThan(611);

			// Taro never stands in the water
			if (type === 'giantTaro') {
				expect(off).toBeGreaterThan(1);
			}

			expect(off).toBeLessThan(3.1);
		}
	});

	it('should put no taro beside a wide river and no boulders in a narrow ditch', () => {
		expect(getBankThings(5, line, 10, 1, 611).every(t => t.type === 'riverRocks')).toBe(true);
		expect(getBankThings(5, line, 1, 1, 611).every(t => t.type === 'giantTaro')).toBe(true);
	});

	it('should keep boulders to the hills', () => {
		expect(suitsBank('riverRocks', 20)).toBe(false);
		expect(suitsBank('riverRocks', 300)).toBe(true);
		expect(suitsBank('giantTaro', 20)).toBe(true);
	});
});
