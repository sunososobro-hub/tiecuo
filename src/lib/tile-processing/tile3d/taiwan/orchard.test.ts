import Vec2 from "~/lib/math/Vec2";
import {getOrchardPoints} from "~/lib/tile-processing/tile3d/taiwan/orchard";

const square = (a: number, b: number): Vec2[] => [[a, a], [b, a], [b, b], [a, b], [a, a]].map(([x, y]) => new Vec2(x, y));

describe('Betel palm orchards', () => {
	it('should plant some plots only, inside the plot and the tile, out of its holes, the same every time', () => {
		const planted = Array.from({length: 200}, (_, id) => id + 1)
			.filter(id => getOrchardPoints(id, [square(100, 160)], 1, 611).length > 0);

		expect(planted.length).toBeGreaterThan(20);
		expect(planted.length).toBeLessThan(90);

		const rings = [square(-30, 80), square(20, 50)];
		const points = getOrchardPoints(planted[0], rings, 1, 611);

		expect(points.length).toBeGreaterThan(100);
		expect(getOrchardPoints(planted[0], rings, 1, 611)).toEqual(points);

		for (const {x, y} of points) {
			expect(Math.min(x, y)).toBeGreaterThan(-0.5);
			expect(Math.max(x, y)).toBeLessThan(80);
			expect(x > 20 && x < 50 && y > 20 && y < 50).toBe(false);
		}
	});
});
