import {describe, expect, test} from '@jest/globals';
import {findFrontWall, getStoreFront, Showcase} from './storeFronts';
import {parsePlaces} from './survival';

// An upright wall from (ax, az) to (bx, bz): it faces left of that direction seen with x right and z up
const wall = (ax: number, az: number, bx: number, bz: number): number[] => [
	ax, 0, az, bx, 0, bz, bx, 3, bz,
	ax, 0, az, bx, 3, bz, ax, 3, az
];

describe('store fronts', () => {
	test('the two chains always get their own colors', () => {
		for (const id of [1, 2]) {
			expect(getStoreFront({brand: '7-Eleven'}, id)).toBe('a');
			expect(getStoreFront({name: '統一超商 楊梅門市'}, id)).toBe('a');
			expect(getStoreFront({name: '全家便利商店'}, id)).toBe('b');
			expect(getStoreFront({'brand:en': 'FamilyMart'}, id)).toBe('b');
		}
		expect([1, 2].map(id => getStoreFront({}, id))).toEqual(['b', 'a']);
	});

	test('only convenience stores get one', () => {
		const places = parsePlaces({elements: [
			{type: 'node', id: 4, lat: 1, lon: 2, tags: {shop: 'convenience', brand: '全家'}},
			{type: 'node', id: 5, lat: 1, lon: 2, tags: {shop: 'supermarket'}}
		]});

		expect(places.map(place => place.front)).toEqual(['b', undefined]);
	});

	test('stands on the nearest wall, facing out, inside its ends', () => {
		const spot = findFrontWall(wall(20, 0, 0, 0), 2, -1, 1);

		expect(spot.x).toBeCloseTo(4);
		expect(spot.z).toBeCloseTo(0);
		expect(spot.size).toBe(1);
		// facing -z
		expect(Math.cos(spot.rotation)).toBeCloseTo(-1);
	});

	test('shrinks on a narrow wall, skips a narrower one', () => {
		expect(findFrontWall(wall(6, 0, 0, 0), 3, -1, 1).size).toBeCloseTo(0.75);
		expect(findFrontWall(wall(4, 0, 0, 0), 2, -1, 1)).toBeNull();
	});

	test('not on a wall that looks at a townhouse', () => {
		expect(findFrontWall(wall(20, 0, 0, 0), 10, -1, 1, (x, z) => z < -3)).toBeNull();
	});

	test('not on a wall with another building against it', () => {
		const roof = [-5, 3, -10, 25, 3, -10, 25, 3, -0.5, -5, 3, -10, 25, 3, -0.5, -5, 3, -0.5];

		expect(findFrontWall([...wall(20, 0, 0, 0), ...roof], 10, -1, 1)).toBeNull();
		expect(findFrontWall([...wall(20, 0, 0, 0), ...roof, ...wall(0, 8, 20, 8)], 10, -1, 1).z).toBeCloseTo(8);
	});
});

describe('Showcase', () => {
	it('stands in the test area, each #183 front west of its second take', () => {
		for (const {lat, lon} of Showcase) {
			expect(lat).toBeGreaterThan(24.91235);
			expect(lat).toBeLessThan(24.91505);
			expect(lon).toBeGreaterThan(121.14421);
			expect(lon).toBeLessThan(121.14719);
		}

		expect(Showcase.map(s => s.model)).toEqual(['storeFrontA', 'storeFrontAGemini', 'storeFrontB', 'storeFrontBGemini']);
	});
});
