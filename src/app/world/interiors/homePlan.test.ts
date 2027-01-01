import {jest, describe, expect, it} from "@jest/globals";

jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import planHouse, {createSides, getCorners, House, Point, Side} from "./housePlan";
import {planPartHouse} from "./partHouse";
import {furnishGroundInSteps} from "./houseRooms";
import {finish} from "~/lib/steps";

// The rooms that a home is cut into (#1189)

const areaOf = (room: Side[]): number => Math.abs(getCorners(room).reduce((sum, [x, z], i, ring) => {
	const [nx, nz] = ring[(i + 1) % ring.length];

	return sum + (x * nz - nx * z) / 2;
}, 0));

const Seeds = [1, 2, 3, 7, 11];

describe('a home', () => {
	it('made of parts has a living room, a small kitchen and a bathroom downstairs', () => {
		for (const seed of Seeds) {
			const house = finish(planPartHouse({floors: ['two', 'balcony']} as any, 0, 0, 0, 1, 0, seed));
			const [bath, kitchen, living] = house.storeys[0].rooms.map(areaOf).sort((a, b) => a - b);

			expect(house.storeys[0].rooms).toHaveLength(3);
			expect(bath).toBeLessThan(7.5);
			expect(kitchen).toBeGreaterThan(6.4);
			expect(living).toBeGreaterThan(20);
		}
	});

	it('of the map has a bathroom on some floor, and no room under 3.5 square meters', () => {
		for (const seed of Seeds) {
			const sides = (): Side[] => createSides([[-3, 0], [3, 0], [3, -11], [-3, -11]] as Point[], 0);
			const house = planHouse({
				floors: [0, 1, 2].map(i => ({sides: sides(), floorHeight: i * 3, ceilingHeight: i * 3 + 3})),
				unit: 1, seed, door: {x: 0, z: 0, inX: 0, inZ: -1}
			});
			const areas = house.storeys.flatMap(({rooms}) => rooms.map(areaOf));

			expect(Math.min(...areas)).toBeGreaterThan(3.4);
			expect(areas.some(area => area < 7.5)).toBe(true);
		}
	});

	it('is told by its real size, not by that in the units of the map', () => {
		// 12 x 13.5 map units in Taiwan are about 10.9 x 12.2 m: under 150 square meters, though not in map units
		const plan = (meter?: number): House => planHouse({
			floors: [0, 1, 2].map(i => ({
				sides: createSides([[-6, 0], [6, 0], [6, -13.5], [-6, -13.5]] as Point[], 0),
				floorHeight: i * 3, ceilingHeight: i * 3 + 3
			})),
			unit: 1, meter, seed: 1, door: {x: 0, z: 0, inX: 0, inZ: -1}
		});
		// a bathroom is only cut out in a home
		const hasBath = (meter?: number): boolean => plan(meter).storeys.some(({rooms}) => rooms.some(r => areaOf(r) < 7.5));

		expect(plan().meter).toBe(1);
		expect(hasBath()).toBe(false);
		expect(hasBath(1.103)).toBe(true);
	});

	it('nearly always has a sofa in its living room', () => {
		const door = {x: 0, z: 0, inX: 0, inZ: -1};
		const found = Array.from({length: 40}, (_, seed) => {
			const house = planHouse({
				floors: [0, 1, 2].map(i => ({
					sides: createSides([[-3, 0], [3, 0], [3, -8.8], [-3, -8.8]] as Point[], 0),
					floorHeight: i * 3.4, ceilingHeight: i * 3.4 + 3.2
				})),
				unit: 1, meter: 1.103, seed: (seed + 1) * 7919, door
			});

			return finish(furnishGroundInSteps(house, (seed + 1) * 7919, door as any)).some(f => f.model === 'sofa');
		}).filter(Boolean).length;

		expect(found).toBeGreaterThanOrEqual(36);
	});
});
