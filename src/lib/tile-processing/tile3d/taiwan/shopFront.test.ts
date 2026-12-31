import getShopFront, {getWallSigns, hasShopFront, isTownKind, Point} from "~/lib/tile-processing/tile3d/taiwan/shopFront";

// A 8 x 10 house; edge 0 goes along z = 0 and faces -z
const ring: Point[] = [[0, 0], [8, 0], [8, 10], [0, 10]];
const house = {ring, ground: [0, 0, 0, 0], scale: 1, floor: 0, storey: 3.3, wallTop: 7, id: 1};

const shutters = (args: Parameters<typeof getShopFront>[0]): ReturnType<typeof getShopFront> =>
	getShopFront(args).filter(p => !p.isPlain);

describe('shop fronts', () => {
	test('the wall facing the road gets the shutters', () => {
		const panels = shutters({...house, roads: [[[-20, -5], [20, -5]]]});

		expect(panels.length).toBe(2);
		panels.forEach(p => expect(p.normal[1]).toBeCloseTo(-1));
	});

	test('every house gets a front, with or without a road', () => {
		expect(getShopFront({...house, roads: []}).length).toBeGreaterThan(0);
	});

	test('signs hang on the wall over the shutters, only along a street', () => {
		const road = {points: <Point[]>[[-20, -9], [40, -9]], halfWidth: 3};
		const long = {...house, ring: <Point[]>[[0, 0], [27, 0], [27, 10], [0, 10]], wallTop: 4.5};
		const signs = [1, 2, 3, 4, 5, 6].flatMap(id => getWallSigns({
			panels: getShopFront({...long, id, roads: [road.points]}), roads: [road], scale: 1, wallTop: 4.5, id
		}));

		expect(signs.length).toBeGreaterThan(6);
		signs.forEach(({x, y, z}) => {
			expect(x).toBeGreaterThan(1.5);
			expect(x).toBeLessThan(25.5);
			expect(z).toBeCloseTo(-0.04);
			// The top of the board
			expect(y + 3.56).toBeLessThanOrEqual(4.5);
		});

		const far = {...road, points: <Point[]>[[-20, -30], [40, -30]]};
		expect([1, 2, 3, 4].flatMap(id => getWallSigns({
			panels: getShopFront({...long, id, roads: [far.points]}), roads: [far], scale: 1, wallTop: 4.5, id
		}))).toEqual([]);
	});

	test('on a slope the bottom follows the ground', () => {
		const [panel] = shutters({...house, ground: [0, 1, 1, 0], floor: 1, roads: [[[-20, -5], [20, -5]]]});

		expect(panel.bottomA).toBeCloseTo(panel.a[0] / 8 + 0.08);
		expect(panel.bottomB).toBeCloseTo(panel.b[0] / 8 + 0.08);
	});

	test('on the low side of a slope a shutter stays one storey high (#944)', () => {
		// The floor of the house is on the high ground, 9 m over the front
		const panels = shutters({...house, ground: [0, 0, 9, 9], floor: 9, wallTop: 16, roads: [[[-20, -5], [20, -5]]]});

		expect(panels.length).toBe(2);
		panels.forEach(p => {
			expect(p.bottomA).toBeCloseTo(0.08);
			expect(p.top).toBeLessThanOrEqual(3.3 + 0.08);
			expect(p.top).toBeGreaterThanOrEqual(3.3);
		});
	});

	test('on every wall and slope a shutter is at most one storey high', () => {
		for (const rise of [0.5, 2, 5, 12]) {
			for (const floor of [0, rise / 2, rise]) {
				const panels = getShopFront({...house, ground: [0, rise, rise, 0], floor, wallTop: floor + 7, roads: [[[-20, -5], [20, -5]]]});

				panels.forEach(p => expect(p.top - Math.min(p.bottomA, p.bottomB)).toBeLessThanOrEqual(3.3 + 1e-9));
			}
		}
	});

	test('one tall storey does not get a shutter as tall', () => {
		const panels = getShopFront({...house, storey: 9, wallTop: 9, roads: []});

		panels.forEach(p => expect(p.top - p.bottomA).toBeLessThanOrEqual(4));
	});

	test('only low houses with no other use', () => {
		const d = {type: 'building' as const, buildingWindows: true, buildingLevels: 3, buildingMinHeight: 0};

		expect(hasShopFront(d)).toBe(true);
		expect(hasShopFront({...d, buildingKind: 'residential'})).toBe(true);
		expect(hasShopFront({...d, buildingKind: 'retail'})).toBe(true);
		expect([undefined, 'yes', 'school', 'residential', 'retail'].map(isTownKind)).toEqual([false, false, false, true, true]);
		expect(hasShopFront({...d, buildingKind: 'school'})).toBe(false);
		expect(hasShopFront({...d, buildingLevels: 6})).toBe(false);
	});
});
