jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const folder = `${__dirname}/../../../lib/tile-processing/tile3d/roadScan`;
		const data = (jest.requireActual("fs") as typeof import("fs")).readFileSync(`${folder}/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer;
	}
}));

import {beforeAll, describe, expect, it, jest} from "@jest/globals";
import loadPlace, {Place} from "~/app/world/infection/wallWalk/loadPlace";
import {countPlanned, follow, look, MostFloors, openTower, walkTower} from "./walkTower";
import {forgetFloor, getCorners, isInRing, isPlanned} from "./housePlan";
import {furnishFlatsInSteps, LeastHidingPlaces} from "./houseRooms";
import {SpotModels} from "~/lib/game/hiding";
import {finish} from "~/lib/steps";

// High blocks of flats of a real tile (#1189, Taipei, © OpenStreetMap contributors): their floors are worked out near
// somebody and forgotten behind them

describe('a tower', () => {
	let place: Place = null;

	beforeAll(async () => {
		(<const>['log', 'warn', 'error', 'info']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
		place = await loadPlace('54894_28055');
	}, 60000);

	// the last one has a corridor that turns (blockWings.ts)
	it.each([[253, 5], [10, 16], [24, 8]])('is walked through from the street to every room and back: building %i, %i floors', (id, floors) => {
		const tower = openTower(place, id);
		const {failures, most, way, ...counts} = walkTower(tower);

		expect(counts.floors).toBe(floors);
		expect(failures).toEqual([]);
		expect(most).toBeLessThanOrEqual(MostFloors);

		// up, down, and up and down again in the middle, with as little time as a frame has
		const [low, high] = [1, 2].map(n => Math.floor(way.length * n / 3));
		const middle = way.slice(low, high);

		for (const path of [way, [...way].reverse(), [...way.slice(0, high), ...[...middle].reverse(), ...middle]]) {
			expect(follow(tower, path, 2)).toMatchObject({stuck: 0, falls: 0});
		}
	}, 600000);

	it('keeps the floors near somebody only, and has the same again after', () => {
		const tower = openTower(place, 10);
		const {house, collision, tile, interior: {door}} = tower;
		const {x, z, upX, upZ} = house.flights[0];
		const at = (level: number): Parameters<typeof look>[1] => (
			{x: x - upX * 0.5, z: z - upZ * 0.5, feet: house.storeys[level].floorHeight, from: null}
		);
		const floorAt = (level: number): number => (
			collision.getFloorHeight(at(level).x + tile.position.x, at(level).z + tile.position.z, house.storeys[level].floorHeight)
		);
		const draw = (level: number): string => JSON.stringify(house.storeys[level]);

		look(tower, at(3));
		look(tower, at(3));
		const first = draw(3);

		expect(isPlanned(house.storeys[3])).toBe(true);
		expect(house.storeys[3].furniture.length).toBeGreaterThan(0);

		look(tower, at(13));

		// nobody who was left there falls: what one stands on stays, and the next ceiling too
		expect(isPlanned(house.storeys[3])).toBe(false);
		house.storeys.forEach(({floorHeight}, level) => expect(floorAt(level)).toBeCloseTo(floorHeight, 5));
		expect(countPlanned(tower)).toBeLessThanOrEqual(MostFloors);

		look(tower, at(3));
		look(tower, at(3));
		expect(draw(3)).toBe(first);

		// away from the house nothing is left of them
		look(tower, {x: door.x - door.inX * 60, z: door.z - door.inZ * 60, feet: 0, from: null});
		expect(countPlanned(tower)).toBe(0);
	}, 60000);

	it('has three places to hide in or more for each flat, on any floor', () => {
		const {house, interior: {door}} = openTower(place, 10);

		for (const level of [1, 8, 15]) {
			finish(house.planFloor(level));
			const {rooms, flats} = house.storeys[level];
			const spots = finish(furnishFlatsInSteps(house, level, 5, door)).filter(f => SpotModels[f.model]);

			expect(flats.length).toBeGreaterThan(1);
			flats.forEach(flat => expect(spots.filter(({x, z}) => (
				flat.rooms.some(i => isInRing(x, z, getCorners(rooms[i])))
			)).length).toBeGreaterThanOrEqual(LeastHidingPlaces));
			forgetFloor(house.storeys[level]);
		}
	}, 60000);
});
