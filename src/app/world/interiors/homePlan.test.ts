import {jest, describe, expect, it} from "@jest/globals";

jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import planHouse, {createSides, getCorners, Point, Side} from "./housePlan";
import {planPartHouse} from "./partHouse";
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
});
