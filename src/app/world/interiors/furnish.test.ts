import {describe, expect, it} from "@jest/globals";
import furnish from "./furnish";
import {OpenedBuilding} from "./openBuilding";
import {getPartHouseRoom} from "./partHouse";

/** A room of 8 x 10 m with its door in the middle of the z = 0 side */
const room: OpenedBuilding = {
	vertices: [],
	floor: [[[0, 0], [8, 0], [8, 10]], [[0, 0], [8, 10], [0, 10]]],
	walls: [
		{ax: 0, az: 0, bx: 8, bz: 0, inX: 0, inZ: 1},
		{ax: 8, az: 0, bx: 8, bz: 10, inX: -1, inZ: 0},
		{ax: 8, az: 10, bx: 0, bz: 10, inX: 0, inZ: -1},
		{ax: 0, az: 10, bx: 0, bz: 0, inX: 1, inZ: 0}
	],
	floorHeight: 0,
	ceilingHeight: 3.4,
	door: {x: 4, z: 0, inX: 0, inZ: 1}
};

describe('furnish', () => {
	const houses = Array.from({length: 40}, (_, seed) => furnish(room, seed, 1));

	it('is the same every time for one house, and differs between houses', () => {
		expect(furnish(room, 7, 1)).toEqual(houses[7]);
		expect(new Set(houses.map(items => items[0].room)).size).toBeGreaterThan(4);
	});

	it('keeps everything inside the walls and away from the door', () => {
		for (const items of houses) {
			expect(items.length).toBeGreaterThan(0);

			for (const {corners} of items) {
				for (const [x, z] of corners) {
					expect(x).toBeGreaterThan(0.19);
					expect(x).toBeLessThan(7.81);
					expect(z).toBeGreaterThan(0.19);
					expect(z).toBeLessThan(9.81);
				}

				const inTheWay = Math.min(...corners.map(c => c[1])) < 2.4 &&
					Math.min(...corners.map(c => c[0])) < 5.5 && Math.max(...corners.map(c => c[0])) > 2.5;

				expect(inTheWay).toBe(false);
			}
		}
	});

	it('leaves out what is taller than the room', () => {
		for (let seed = 0; seed < 40; seed++) {
			for (const {height} of furnish({...room, ceilingHeight: 1.5}, seed, 1)) {
				expect(height).toBeLessThanOrEqual(1.5);
			}
		}
	});

	it('puts what a home must have even into the narrow townhouse', () => {
		const home = getPartHouseRoom(0, 0, 0, 1, 0);
		const homes = Array.from({length: 400}, (_, i) => furnish(home, (i + 1) * 977, 1));
		const share = (name: string, model: string): number => {
			const rooms = homes.filter(items => items[0]?.room === name);

			return rooms.filter(items => items.some(item => item.model === model)).length / rooms.length;
		};

		for (const [room, model] of [['客廳', 'sofa'], ['客廳', 'altar_table'], ['客廳', 'coffee_table'], ['臥室', 'double_bed'], ['臥室', 'wardrobe'], ['廚房', 'fridge']]) {
			expect(share(room, model)).toBeGreaterThan(0.9);
		}

		// the stairs leave no wall for all four: the television is the one that has to go now and then
		expect(share('客廳', 'tv_cabinet')).toBeGreaterThan(0.6);
	});
});
