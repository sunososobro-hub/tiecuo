import {describe, expect, it} from "@jest/globals";
import planBlockInSteps, {isBlock} from "./blockPlan";
import {createSides, getCorners, getStairArea, House, isInRing, Point, Side} from "./housePlan";
import {furnishFlatsInSteps, LeastHidingPlaces} from "./houseRooms";
import {isStoreyNear} from "./houseWalls";
import {WallThickness} from "./openBuilding";
import {SpotModels} from "~/lib/game/hiding";
import {finish} from "~/lib/steps";

// The floors of a block of flats (#1189)

const door = {x: 0, z: 0, inX: 0, inZ: -1};
const boxOf = (width: number, depth: number): Point[] => [[-width / 2, 0], [width / 2, 0], [width / 2, -depth], [-width / 2, -depth]];

const plan = (corners: Point[], seed: number, storeys: number = 4): House => finish(planBlockInSteps({
	floors: [0, 1, 2].map(i => ({sides: createSides(corners, WallThickness), floorHeight: i * 3.2, ceilingHeight: i * 3.2 + 3})),
	unit: 1, meter: 1.1, seed, door
}, storeys));

/** Small, middle and large; then deep with the door at the narrow end, and with a notch */
const Shapes: Record<string, Point[]> = {
	small: boxOf(16, 13), middle: boxOf(24, 17), large: boxOf(44, 24), deep: boxOf(13, 24),
	notched: [[-12, 0], [12, 0], [12, -9], [4, -9], [4, -18], [-12, -18]]
};

const areaOf = (room: Side[]): number => Math.abs(getCorners(room).reduce((sum, [x, z], i, ring) => {
	const [nx, nz] = ring[(i + 1) % ring.length];

	return sum + (x * nz - nx * z) / 2;
}, 0));

describe('a block of flats', () => {
	it('is told from a house and from what nobody lives in', () => {
		expect(isBlock(3, 120)).toBe(false);
		expect(isBlock(5, 150)).toBe(false);
		expect(isBlock(6, 120)).toBe(true);
		expect(isBlock(4, 300)).toBe(true);
		expect(isBlock(4, 300, true)).toBe(false);
		expect(isBlock(2, 300)).toBe(false);
		expect(isBlock(5, 4000)).toBe(false);
	});

	it.each(Object.keys(Shapes))('has a hall with the stairs and two flats or more on every floor: %s', name => {
		for (let seed = 1; seed <= 6; seed++) {
			const {storeys, flights, unit} = plan(Shapes[name], seed);

			for (const {rooms, flats, partitions} of storeys) {
				const [hall] = rooms.map(getCorners);

				expect(flats.length).toBeGreaterThanOrEqual(2);
				expect(getStairArea(flights[0], unit).every(([x, z]) => isInRing(x, z, hall))).toBe(true);
				// each has just one door to the hall, in its first room
				expect(rooms[0].flatMap(side => side.gaps).filter(gap => gap.kind === 'door').length)
					.toBeGreaterThanOrEqual(flats.length);

				for (const flat of flats) {
					expect(flat.rooms.reduce((sum, i) => sum + areaOf(rooms[i]), 0)).toBeGreaterThan(15);
				}

				expect(partitions.filter(p => !p.isSolid).every(({from, to, ax, az, bx, bz}) => (
					from > 0 && to < Math.hypot(bx - ax, bz - az)
				))).toBe(true);
			}

			expect(isInRing(door.x, door.z - 1, getCorners(storeys[0].rooms[0]))).toBe(true);
		}
	});

	it('looks the same every time', () => {
		expect(plan(Shapes.middle, 5)).toEqual(plan(Shapes.middle, 5));
	});

	it('has a lift from six storeys on', () => {
		expect(plan(Shapes.middle, 1, 5).storeys[1].lift).toBeUndefined();

		const house = plan(Shapes.middle, 1, 6);

		expect(finish(furnishFlatsInSteps(house, 1, 1, door)).filter(f => f.model === 'elevator_door')).toHaveLength(1);
	});

	it('is left alone where there is no room for stairs and flats', () => {
		expect(plan(boxOf(40, 3), 1)).toBeNull();
	});

	it('has at least three places to hide in for each flat', () => {
		for (const name of Object.keys(Shapes)) {
			for (let seed = 1; seed <= 3; seed++) {
				const house = plan(Shapes[name], seed);
				const furniture = finish(furnishFlatsInSteps(house, 1, seed, door)).filter(f => SpotModels[f.model]);
				const counts = house.storeys[1].flats.map(({rooms}) => furniture.filter(({x, z}) => (
					rooms.some(i => isInRing(x, z, getCorners(house.storeys[1].rooms[i])))
				)).length);

				expect([name, seed, Math.min(...counts) >= LeastHidingPlaces]).toEqual([name, seed, true]);
			}
		}
	});

	it('is only furnished near the floor one is on, a house on all', () => {
		expect([0, 3.2, 6.4, 9.6].map(floorHeight => isStoreyNear({flats: [], floorHeight}, 3.2))).toEqual([true, true, true, false]);
		expect(isStoreyNear({floorHeight: 9.6}, 0)).toBe(true);
	});
});
