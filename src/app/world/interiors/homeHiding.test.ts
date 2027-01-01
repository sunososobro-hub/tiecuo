import {jest, describe, expect, it} from "@jest/globals";

jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import planHouse, {createSides, Point} from "./housePlan";
import {planPartHouse} from "./partHouse";
import {furnishGroundInSteps, furnishUpstairs, HidingModels, LeastHidingPlaces} from "./houseRooms";
import {SpotModels} from "~/lib/game/hiding";
import {finish} from "~/lib/steps";

// Every home has somewhere to hide (#1189)

/** Places to hide in: in the whole house, and upstairs alone */
function count(house: any, seed: number, door: any): number[] {
	const ground = finish(furnishGroundInSteps(house, seed, door));
	furnishUpstairs(house, seed, door);
	const up = house.storeys.slice(1).flatMap((s: any) => s.furniture);

	return [[...ground, ...up], up].map(all => all.filter((f: any) => SpotModels[f.model]).length);
}

const mapHome = (width: number, depth: number, storeys: number, seed: number): any => planHouse({
	floors: Array.from({length: storeys}, (_, i) => ({
		sides: createSides([[-width / 2, 0], [width / 2, 0], [width / 2, -depth], [-width / 2, -depth]] as Point[], 0),
		floorHeight: i * 3, ceilingHeight: i * 3 + 3
	})),
	unit: 1, seed, door: {x: 0, z: 0, inX: 0, inZ: -1}
});

describe('a home', () => {
	it('counts as hiding places what one hides in', () => {
		expect([...HidingModels].sort()).toEqual(Object.keys(SpotModels).sort());
	});

	it('made of parts has at least three places to hide in', () => {
		for (const floors of [['two'], ['two', 'balcony'], ['two', 'balcony', 'balcony']]) {
			for (let seed = 1; seed <= 25; seed++) {
				const house = finish(planPartHouse({floors} as any, 0, 0, 0, 1, 0, seed));

				expect(count(house, seed, {x: 0, z: -2.5, inX: 0, inZ: -1})[0]).toBeGreaterThanOrEqual(LeastHidingPlaces);
			}
		}
	});

	it('of the map has at least three places to hide in, and a bed or a wardrobe upstairs', () => {
		for (const [width, depth] of [[4.5, 9], [6, 11], [9, 12]]) {
			for (let seed = 1; seed <= 25; seed++) {
				const [all, up] = count(mapHome(width, depth, 2, seed), seed, {x: 0, z: 0, inX: 0, inZ: -1});

				expect(all).toBeGreaterThanOrEqual(LeastHidingPlaces);
				expect(up).toBeGreaterThan(0);
			}
		}
	});
});
