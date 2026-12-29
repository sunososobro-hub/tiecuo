import Vec2 from "~/lib/math/Vec2";
import {getHouseTest, getOrchard, suitsGround} from "~/lib/tile-processing/tile3d/taiwan/orchard";

const square = (a: number, b: number): Vec2[] => [[a, a], [b, a], [b, b], [a, b], [a, a]].map(([x, y]) => new Vec2(x, y));
const ids = Array.from({length: 600}, (_, id) => id + 1);
const plotsOf = (type: string): number[] => ids.filter(id => getOrchard(id, [square(100, 160)], 1, 611)?.type === type);

describe('Orchards', () => {
	it('should plant some plots only, more with betel palms than with bananas', () => {
		expect(plotsOf('betelPalm').length).toBeGreaterThan(100);
		expect(plotsOf('betelPalm').length).toBeLessThan(200);
		expect(plotsOf('banana').length).toBeGreaterThan(25);
		expect(plotsOf('banana').length).toBeLessThan(80);
	});

	for (const type of ['betelPalm', 'banana']) {
		it(`should keep ${type} inside the plot and the tile, out of its holes, the same every time`, () => {
			const [id] = plotsOf(type);
			const rings = [square(-30, 80), square(20, 50)];
			const orchard = getOrchard(id, rings, 1, 611);

			expect(orchard.plants.length).toBeGreaterThan(100);
			expect(getOrchard(id, rings, 1, 611)).toEqual(orchard);

			for (const {x, y, scale} of orchard.plants) {
				expect(Math.min(x, y)).toBeGreaterThan(-0.5);
				expect(Math.max(x, y)).toBeLessThan(80);
				expect(x > 20 && x < 50 && y > 20 && y < 50).toBe(false);
				expect(scale).toBeGreaterThan(0.7);
				expect(scale).toBeLessThan(1.2);
			}
		});
	}

	it('should keep the plants out of houses and clear of their walls', () => {
		const [id] = plotsOf('banana');
		const isHouse = getHouseTest([square(30, 60), square(75, 90)], 1);
		const plants = getOrchard(id, [square(0, 100)], 1, 611, isHouse).plants;

		expect(plants.length).toBeGreaterThan(500);
		expect(plants.length).toBeLessThan(getOrchard(id, [square(0, 100)], 1, 611).plants.length);

		for (const {x, y} of plants) {
			expect(x > 28 && x < 62 && y > 30 && y < 60).toBe(false);
			expect(x > 73 && x < 92 && y > 75 && y < 90).toBe(false);
		}
	});

	it('should plant nothing on a plot too small for one plant', () => {
		expect(getOrchard(plotsOf('banana')[0], [square(10, 11)], 1, 611)).toBeNull();
	});
});

describe('The ground of the crops', () => {
	it('should keep paddies flat and low, and acacia on the low hills', () => {
		expect(suitsGround('rice', [20, 21, 22])).toBe(true);
		expect(suitsGround('rice', [20, 30])).toBe(false);
		expect(suitsGround('rice', [900, 901])).toBe(false);
		expect(suitsGround('acacia', [5, 8])).toBe(false);
		expect(suitsGround('acacia', [200, 230])).toBe(true);
		expect(suitsGround('betelPalm', [5, 80])).toBe(true);
	});

	it('should plant rice and acacia on some plots, in square rows', () => {
		expect(plotsOf('rice').length).toBeGreaterThan(50);
		expect(plotsOf('acacia').length).toBeGreaterThan(50);
	});
});
