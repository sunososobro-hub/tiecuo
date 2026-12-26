import {describe, expect, test} from '@jest/globals';
import cutAway from './cutAway';
import placeShop, {getHouseFootprint, getOverlap, isTouching, readFootprint, Rect, toLocal} from './shopPlacing';
import {getShopKind, getShopModel, ShopKinds, ShopOrder} from './shopKinds';
import {isOnRoad} from './traffic';
import {RoadRank} from './cars';

/** A block with a flat roof, as the map draws them: the corners go round so that the walls look out */
export function block(x0: number, z0: number, x1: number, z1: number, height: number): number[] {
	const corners = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];
	const triangles: number[] = [];

	corners.forEach(([ax, az], i) => {
		const [bx, bz] = corners[(i + 1) % 4];
		triangles.push(ax, 0, az, bx, 0, bz, bx, height, bz, ax, 0, az, bx, height, bz, ax, height, az);
	});

	return [...triangles, x0, height, z0, x0, height, z1, x1, height, z1, x0, height, z0, x1, height, z1, x1, height, z0];
}

const footprint = (id: string, positions: number[]): ReturnType<typeof readFootprint> => readFootprint(id, positions, 0, positions.length / 3, 1);
const road = {points: [[-100, 20], [100, 20]] as [number, number][], half: 4, oneway: false, rank: RoadRank.Lane};
const {coffee, gasStation, policeStation} = ShopKinds;

describe('shop kinds', () => {
	test('every kind of place gets its building', () => {
		const kinds = ([
			[{shop: 'convenience'}, 'convenience'], [{shop: 'supermarket', name: '全聯福利中心'}, 'supermarket'],
			[{shop: 'supermarket', name: '家樂福 重慶店'}, 'hypermarket'], [{shop: 'supermarket', name: '家樂福便利購'}, 'supermarket'],
			[{amenity: 'cafe', cuisine: 'bubble_tea'}, 'drinks'], [{amenity: 'cafe'}, 'coffee'],
			[{amenity: 'fast_food', cuisine: 'breakfast'}, 'breakfast'], [{amenity: 'fast_food', cuisine: 'burger'}, 'fastFood'],
			[{amenity: 'restaurant'}, 'eatery'], [{amenity: 'fuel'}, 'gasStation'], [{amenity: 'post_office'}, 'postOffice'],
			[{amenity: 'bank'}, 'bank'], [{railway: 'station'}, 'trainStation'], [{railway: 'station', station: 'subway'}, null],
			[{railway: 'subway_entrance'}, 'metroEntrance'], [{amenity: 'police'}, 'policeStation'], [{amenity: 'fire_station'}, 'fireStation'],
			[{amenity: 'pharmacy'}, 'retail'], [{shop: 'clothes'}, 'retail'], [{shop: 'car_repair'}, null], [{amenity: 'school'}, null]
		] as [Record<string, string>, string | null][]);

		for (const [tags, kind] of kinds) {
			expect([tags, getShopKind(tags)]).toEqual([tags, kind]);
		}

		expect(new Set(kinds.map(k => k[1]).filter(Boolean))).toEqual(new Set(ShopOrder));
	});

	test('a place always gets the same of two models, the chains by their name', () => {
		expect([4, 5, 4].map(id => getShopModel('convenience', {}, id))).toEqual(['storeFrontAGemini', 'storeFrontBGemini', 'storeFrontAGemini']);
		expect(getShopModel('convenience', {brand: '全家'}, 4)).toBe('storeFrontBGemini');
	});
});

describe('cutAway', () => {
	test('a hole in a wall: what is left has the area of the wall without the box', () => {
		// x, y, z and a number that goes along with x
		const corner = (x: number, y: number): number[] => [x, y, 0, x * 2];
		const wall = [corner(0, 0), corner(10, 0), corner(10, 10), corner(0, 0), corner(10, 10), corner(0, 10)];
		const left = cutAway(new Float32Array(wall.flat()), 4, [[1, 0, 0, -2], [-1, 0, 0, 6], [0, -1, 0, 5]]);
		let area = 0;

		for (let i = 0; i < left.length; i += 12) {
			const [ax, ay, , a, bx, by, , , cx, cy] = left.subarray(i, i + 12);

			area += ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
			expect(a).toBeCloseTo(ax * 2);
		}

		expect(area).toBeCloseTo(80);
	});
});

describe('placeShop', () => {
	const tower = footprint('tower', block(0, 0, 30, 12, 30));

	test('reads a building', () => {
		expect(tower.area).toBeCloseTo(360);
		expect(tower.walls).toHaveLength(8);
		expect(tower.walls.map(w => w.nz).sort()[0]).toBeCloseTo(-1);
		expect(tower.walls.every(w => Math.abs((w.ax + w.bx) / 2 + w.nx - 15) > 14 || Math.abs((w.az + w.bz) / 2 + w.nz - 6) > 6)).toBe(true);
	});

	test('in the wall that looks at the road, cut out of a tall building', () => {
		const spot = placeShop(5, 3, coffee, {buildings: [tower], roads: [road], scale: 1}, []);

		expect(spot.cuts).toEqual(['tower']);
		expect(spot.swaps).toEqual([]);
		expect(Math.cos(spot.rotation)).toBeCloseTo(1);
		expect(spot.x).toBeCloseTo(5);
		// the front of the model is a hand before the wall
		expect(spot.z + coffee.body.front).toBeCloseTo(12.1);
	});

	test('two shops at one point stand side by side', () => {
		const town = {buildings: [tower], roads: [road], scale: 1};
		const first = placeShop(5, 3, coffee, town, []);
		const second = placeShop(5, 3, coffee, town, [first]);

		expect(isTouching(first, second)).toBe(false);
		expect(second.z).toBeCloseTo(first.z);
	});

	test('takes the place of a small house', () => {
		const spot = placeShop(5, 6, coffee, {buildings: [footprint('house', block(0, 4, 8, 12, 5))], roads: [road], scale: 1}, []);

		expect(spot.swaps).toEqual(['house']);
	});

	test('moves back into the house when the road is close', () => {
		const spot = placeShop(5, 3, coffee, {buildings: [tower], roads: [{...road, points: [[-100, 16.5], [100, 16.5]]}], scale: 1}, []);

		expect(spot.z + coffee.body.edge).toBeLessThanOrEqual(12.5);
		expect(spot.z + coffee.body.edge).toBeGreaterThan(12);
	});

	test('between two townhouses of a row', () => {
		const buildings = [0, 1, 2].map(i => getHouseFootprint(`h${i}`, i * 4.5, 0, 12, 0, 4.5, 12, 13));
		const spot = placeShop(5, 8, coffee, {buildings, roads: [road], scale: 1}, []);

		expect(spot.cuts).toContain('h1');
		expect(spot.z + coffee.body.front).toBeCloseTo(12.1);
	});

	test('in the open it looks at the road and does not stand in it', () => {
		for (const z of [0, 16, 20, 23, 40]) {
			const spot = placeShop(0, z, gasStation, {buildings: [], roads: [road], scale: 1}, []);

			for (const across of [-1, 0, 1]) {
				for (const along of [spot.back, spot.edge]) {
					const [fx, fz] = [Math.sin(spot.rotation), Math.cos(spot.rotation)];
					expect(isOnRoad([road], spot.x + fz * across * spot.half + fx * along, spot.z - fx * across * spot.half + fz * along)).toBe(false);
				}
			}

			// the road is before it
			expect(toLocal(spot, spot.x, 20).along).toBeGreaterThan(gasStation.body.edge);
		}
	});

	test('a gas station does not go into a big building, a police station does', () => {
		const hall = footprint('hall', block(-50, -80, 50, 12, 10));

		expect(placeShop(0, 0, gasStation, {buildings: [hall], roads: [road], scale: 1}, [])).toBeNull();
		expect(placeShop(0, 50, policeStation, {buildings: [footprint('b', block(-50, 25, 50, 80, 20))], roads: [], scale: 1}, []).cuts).toEqual(['b']);
	});

	test('a roof without walls is read, and a gas station under its canopy cuts it away (#357)', () => {
		// building=roof as the map draws it: one flat plane in the air, no walls (蘆洲中油, 318 m² at 4 m)
		const canopy = (x0: number, z0: number, x1: number, z1: number): number[] => [
			x0, 4, z0, x0, 4, z1, x1, 4, z1, x0, 4, z0, x1, 4, z1, x1, 4, z0
		];
		const roof = footprint('roof', canopy(-14, -6, 14, 12));

		expect(roof.walls).toEqual([]);
		expect(roof.area).toBeCloseTo(28 * 18);

		// The point of the station is under its own canopy: it still stands, and the canopy makes way
		const spot = placeShop(0, 3, gasStation, {buildings: [roof], roads: [road], scale: 1}, []);

		expect(spot).not.toBeNull();
		expect([...spot.swaps, ...spot.cuts]).toContain('roof');

		// Even a canopy far bigger than the model does not keep the station out
		const big = footprint('big', canopy(-30, -20, 30, 16));
		const under = placeShop(0, 0, gasStation, {buildings: [big], roads: [road], scale: 1}, []);

		expect(under).not.toBeNull();
		expect([...under.swaps, ...under.cuts]).toContain('big');
	});

	test('the overlap with a rectangle', () => {
		const rect: Rect = {x: 15, z: 12, rotation: 0, half: 5, back: -4, edge: 4};

		expect(getOverlap(tower, rect)).toBeCloseTo(40);
		expect(getOverlap(tower, {...rect, x: 100})).toBe(0);
	});
});
