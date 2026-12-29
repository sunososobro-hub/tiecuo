import getShopFront, {getWallSigns, hasShopFront, isTownKind, Point} from "~/lib/tile-processing/tile3d/taiwan/shopFront";

// A 8 x 10 house; edge 0 goes along z = 0 and faces -z
const ring: Point[] = [[0, 0], [8, 0], [8, 10], [0, 10]];
const house = {ring, ground: [0, 0, 0, 0], scale: 1, floor: 0, storey: 3.3, wallTop: 7, id: 1};

describe('shop fronts', () => {
	test('the wall facing the road gets the shutters', () => {
		const panels = getShopFront({...house, roads: [[[-20, -5], [20, -5]]]});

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
		const [panel] = getShopFront({...house, ground: [0, 1, 1, 0], floor: 1, roads: [[[-20, -5], [20, -5]]]});

		expect(panel.bottomA).toBeCloseTo(panel.a[0] / 8 + 0.08);
		expect(panel.bottomB).toBeCloseTo(panel.b[0] / 8 + 0.08);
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
