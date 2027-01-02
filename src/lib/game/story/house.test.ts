import getMapmoor from "../../mapmoor";
import {finish} from "../../steps";
import MathUtils from "../../math/MathUtils";
import {HouseDepth, HouseRecipes, HouseWidth} from "../../tile-processing/tile3d/taiwan/houseRecipes";
import {planPartHouse} from "../../../app/world/interiors/partHouse";
import {createInnerDoor} from "../../../app/world/interiors/doors";
import {getPlaceId} from "../../../app/world/people/Settlement";
import {HomeRange} from "../stash";
import {createYard, findAtHouse, getDoorstep, getHomeLots, getHouseFrame, getHouseMiddle, getParking, placeAtHouse} from "./house";
import {getSurvival} from "./survival";

const {outbreak: {home}} = getSurvival();
const [TileX, TileY] = [54884, 28040];

/** The thing the map code makes of the lot */
function build(): {instanceType: string; x: number; z: number; rotation: number} {
	const part = getMapmoor().createHouses({
		map: {nodes: [], polylines: [], areas: []} as any, x: TileX, y: TileY, scale: 1, ground: {materialNumbers: {}} as any,
		size: {width: HouseWidth, depth: HouseDepth} as any, floors: HouseRecipes.map(({floors}) => floors.length), signs: 5,
		lots: getHomeLots(home, TileX, TileY)
	}) as any;
	part.setMercatorScale(MathUtils.getMercatorScaleFactorForTile(TileX, TileY, 16));
	part.getRequestedHeightPositions().callback(new Float64Array(4));
	part.createSlab = (): null => null;

	return part.getFeatures().filter((one: {type: string}) => one?.type === 'instance');
}

test('the house is one lot of its own tile and of no other, and nothing hangs a shop sign on it', () => {
	expect(getHomeLots(home, TileX + 1, TileY)).toEqual([]);
	expect(getHomeLots(home, TileX, TileY)).toHaveLength(1);

	const [house, ...others] = build() as any;
	const frame = getHouseFrame(home);
	const offset = MathUtils.tile2meters(TileX, TileY + 1, 16);

	expect(others).toEqual([]);
	expect(house.x + offset.x).toBeCloseTo(frame.x, 1);
	expect(house.z + offset.y).toBeCloseTo(frame.z, 1);
	expect(Math.sin(house.rotation)).toBeCloseTo(frame.fx, 5);
	expect(Math.cos(house.rotation)).toBeCloseTo(frame.fz, 5);
});

test('it is a house with a shutter that shuts, and a back room downstairs that gets a door', () => {
	const [{instanceType}] = build() as any;
	const recipe = HouseRecipes[+instanceType.slice('house'.length)];
	const frame = getHouseFrame(home);
	const house = finish(planPartHouse(recipe, 0, 0, 0, 1, 0, getPlaceId(frame.x, frame.z)));
	const [ground] = house.storeys;

	expect(recipe.shutter).toBe('shutter');
	// the front room, the back room, and a bathroom that is only to be reached from there
	expect(ground.rooms).toHaveLength(3);
	expect(ground.rooms[0].filter(({isPartition}) => isPartition).flatMap(({gaps}) => gaps)).toHaveLength(1);

	const state = {isLocked: false, isOpen: false, isTried: true, swing: 0, rattle: 0};
	const door = createInnerDoor(ground.partitions[0], {x: -1.15, z: -3.2, inX: 0, inZ: -1}, 0, 1, state);

	// into the back room, and as wide as the hole
	expect(door.inZ).toBeCloseTo(-1.1, 5);
	expect(Math.hypot(door.alongX, door.alongZ)).toBeCloseTo(1.1, 5);
	expect(door.hingeX + door.alongX / 2).toBeCloseTo(door.x, 5);
});

test('all of the house counts as home, and a new game begins before its door', () => {
	const frame = getHouseFrame(home);
	const middle = getHouseMiddle(frame);

	for (const [out, right] of [[0, 0], [0, 2.2], [-HouseDepth, -2.2], [-HouseDepth, 2.2]]) {
		const {x, z} = placeAtHouse(frame, out, right);
		expect(Math.hypot(x - middle.x, z - middle.z) / frame.scale).toBeLessThan(HomeRange);
	}

	const start = getDoorstep(home);
	const at = MathUtils.degrees2meters(start.lat, start.lon);
	const away = ((at.x - frame.x) * frame.fx + (at.y - frame.z) * frame.fz) / frame.scale;

	// off the road, and near enough to see what house it is
	expect(away).toBeGreaterThan(4);
	expect(away).toBeLessThan(home.drive - 4);
});

test('no tree of the map stands in the house, close around it or on the way to the road (W7)', () => {
	const frame = getHouseFrame(home);
	const isYard = createYard(home);
	const at = (out: number, right: number): boolean => {
		const {x, z} = placeAtHouse(frame, out, right);

		return isYard(x, z);
	};

	for (const right of [-HouseWidth / 2 - 5, 0, HouseWidth / 2 + 5]) {
		for (const out of [-HouseDepth - 5, -HouseDepth / 2, 0, 5, home.drive - 1]) {
			expect([right, out, at(out, right)]).toEqual([right, out, true]);
		}
	}

	expect([at(-HouseDepth - 30, 0), at(0, 30), at(home.drive + 5, 0)]).toEqual([false, false, false]);
});

test('the car stands clear of the house and looks away from the door, towards the road', () => {
	const frame = getHouseFrame(home);
	const {x, z, heading} = getParking(home);
	const nose = {x: x + Math.sin(heading) * 2.3 * frame.scale, z: z + Math.cos(heading) * 2.3 * frame.scale};
	const tail = {x: 2 * x - nose.x, z: 2 * z - nose.z};

	expect(Math.min(findAtHouse(frame, nose).out, findAtHouse(frame, tail).out)).toBeGreaterThan(1.8);
	expect(findAtHouse(frame, nose).out).toBeGreaterThan(findAtHouse(frame, tail).out);
	expect(Math.abs(findAtHouse(frame, nose).right)).toBeGreaterThan(Math.abs(findAtHouse(frame, tail).right));
	expect(Math.abs(findAtHouse(frame, tail).right - -1.15)).toBeGreaterThan(2);
});
