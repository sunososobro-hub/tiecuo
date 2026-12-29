import {describe, expect, it} from "@jest/globals";
import furnish, {BackRooms, GroundRooms, UpperRooms} from "./furnish";
import {OpenedBuilding} from "./openBuilding";
import {getPartHouseRoom} from "./partHouse";
import createShutInMeter from "./wayOut";

// Nothing may shut anybody into a part of a room (#810): from every place to stand there is a way to the door

/** A plain room with its door in the middle of the z = 0 side */
const box = (wide: number, deep: number): OpenedBuilding => ({
	vertices: [],
	floor: [[[0, 0], [wide, 0], [wide, deep]], [[0, 0], [wide, deep], [0, deep]]],
	walls: [
		{ax: 0, az: 0, bx: wide, bz: 0, inX: 0, inZ: 1},
		{ax: wide, az: 0, bx: wide, bz: deep, inX: -1, inZ: 0},
		{ax: wide, az: deep, bx: 0, bz: deep, inX: 0, inZ: -1},
		{ax: 0, az: deep, bx: 0, bz: 0, inX: 1, inZ: 0}
	],
	floorHeight: 0,
	ceilingHeight: 3.4,
	door: {x: wide / 2, z: 0, inX: 0, inZ: 1}
});

describe('every room has a way out', () => {
	const shapes: [string, OpenedBuilding][] = [
		['a townhouse of parts', getPartHouseRoom(0, 0, 0, 1, 0)], ['a narrow house', box(4, 9)], ['a small house', box(5, 5)],
		['a big house', box(10, 12)]
	];
	const rooms = [...new Set([...GroundRooms, ...BackRooms, ...UpperRooms])];

	it.each(shapes)('%s', (_, shape) => {
		const bad: string[] = [];

		for (const type of rooms) {
			for (let seed = 0; seed < 15; seed++) {
				const items = furnish(shape, seed, 1, [type]);
				const measure = createShutInMeter(shape, 1);

				if (measure([...items.map(o => o.corners), ...shape.taken ?? []]) > measure(shape.taken ?? [])) {
					bad.push(`${type} ${seed} (${items.map(o => o.model).join(' ')})`);
				}
			}
		}

		expect(bad).toEqual([]);
	});
});

it('finds the part of a room that furniture shuts off', () => {
	const measure = createShutInMeter(box(4, 9), 1);
	expect(measure([])).toBe(0);
	expect(measure([[[0, 4], [4, 4], [4, 5], [0, 5]]])).toBeGreaterThan(5);
});
