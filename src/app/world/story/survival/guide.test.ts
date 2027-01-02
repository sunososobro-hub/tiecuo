import {Facility, getGuide} from "../../../../lib/game/mapGuide";
import {roadTileAt, RoadTileSize} from "../../../../lib/game/roadTiles";
import {getSurvival} from "../../../../lib/game/story/survival";
import {getWords} from "../../../../lib/game/story/words";
import type {RouteRoad} from "../../../../../partmoor/route/route.js";
import Guide, {GuideNow} from "./Guide";

// A street of 400 m to the north with a shop at its end, and a longer way round to the east, all in one tile
const North = Math.PI * 6378137 - 28000 * RoadTileSize;
const West = 54000 * RoadTileSize - Math.PI * 6378137;
const at = (north: number, east: number): {x: number; z: number} => ({x: North - RoadTileSize + 50 + north, z: West + 100 + east});
const road = (...points: [number, number][]): RouteRoad => ({points: points.map(([n, e]): [number, number] => [at(n, e).x, at(n, e).z]), cost: 1});
const Shop: Facility = {id: '5', kind: 'convenience', ...at(400, 10)};
const Pump: Facility = {id: '6', kind: 'fuel', ...at(0, 300)};

let roads: RouteRoad[] = [];

jest.mock("../../../../lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true, default: async (): Promise<ArrayBuffer> => new ArrayBuffer(1), getOwnMapInfo: async (): Promise<object> => ({})
}));
jest.mock("../../../../lib/game/ownPlaces", () => ({readFacilities: async (): Promise<Facility[]> => [Shop, Pump]}));
jest.mock("../../../../lib/game/roadTiles", () => {
	const real = jest.requireActual("../../../../lib/game/roadTiles");

	return {...real, readRoads: (_: unknown, x: number, y: number): RouteRoad[] => x === 54000 && y === 28000 ? roads : []};
});

const {outbreak: {guide: numbers}} = getSurvival();
const create = (isSunk: (x: number, z: number) => boolean | null = (): boolean => false): Guide => (
	new Guide(numbers, getWords().guide, getWords().goals.distance, {lat: 25, lon: 121}, 1, isSunk, {})
);

/** Some seconds there, with time for what is asked for to come */
async function stay(guide: Guide, more: Partial<GuideNow>, seconds: number = 8): Promise<void> {
	for (let t = 0; t < seconds; t += 0.1) {
		guide.update({...at(0, 0), scale: 1, seconds: 0.1, bearing: 0, isDriving: false, goal: null, next: null, home: null, cars: [], hasSignal: true, ...more});
		await Promise.resolve();
		await Promise.resolve();
		await Promise.resolve();
	}
}

beforeEach(() => {
	roads = [road([0, 0], [400, 0]), road([0, 0], [0, 200], [400, 200], [400, 0])];
	expect(roadTileAt(at(0, 0).x, at(0, 0).z)).toEqual([54000, 28000]);
});

afterEach(() => create().clear());

test('one is led along the road, and told how far that is; without roads by the arrow in a straight line', async () => {
	const guide = create();

	await stay(guide, {goal: Shop, home: at(0, 0)});
	expect(guide.way).toMatchObject({isAlong: true});
	expect(guide.way.metres).toBeCloseTo(410, -1);
	expect(Math.abs(guide.way.turn)).toBeLessThan(0.05);
	expect(getGuide().distance).toBe('沿路 410 公尺');
	expect(getGuide().way).toHaveLength(3);
	expect(getGuide().facilities).toEqual([Shop, Pump]);

	roads = [];
	const lost = create();

	await stay(lost, {goal: Shop});
	expect(lost.way).toMatchObject({isAlong: false});
	expect(lost.way.metres).toBeCloseTo(Math.hypot(400, 10), 5);
	expect(getGuide()).toMatchObject({way: null, distance: '直線 400 公尺'});
});

test('whoever takes another road is led on from there', async () => {
	const guide = create();

	await stay(guide, {goal: Shop});
	await stay(guide, {goal: Shop, ...at(0, 190)}, 4);
	expect(guide.way.metres).toBeCloseTo(10 + 400 + 190, -1.5);
	expect(guide.way.isAlong).toBe(true);
	// by the road ahead, not by the houses between
	expect(guide.way.turn).toBeGreaterThan(-0.1);
});

test('not through deep water, where the way round is known', async () => {
	const guide = create((x, z) => Math.abs(x - at(200, 0).x) < 8 && Math.abs(z - at(200, 0).z) < 8);

	await stay(guide, {goal: Shop});
	expect(guide.way.metres).toBeCloseTo(790, -1);

	// of a town that is not there yet nobody knows
	const far = create(() => null);

	await stay(far, {goal: Shop});
	expect(far.way.metres).toBeCloseTo(410, -1);
});

test('a place chosen on the map goes before what the story wants, until one is there or has had enough', async () => {
	const guide = create();

	guide.goalText = '買水';
	await stay(guide, {goal: Shop});
	getGuide().pick(Pump);
	await stay(guide, {goal: Shop}, 2);
	expect(getGuide()).toMatchObject({picked: Pump, target: Pump, goal: '去加油站'});
	expect(guide.way.metres).toBeCloseTo(300, -1.5);

	getGuide().pick(null);
	await stay(guide, {goal: Shop}, 2);
	expect(getGuide()).toMatchObject({picked: null, target: Shop, goal: '買水'});

	getGuide().pick(Pump);
	await stay(guide, {goal: Shop, ...at(0, 290)}, 2);
	expect(getGuide()).toMatchObject({picked: null, target: Shop});
});

test('only what the player knows is on the map, and the nearest is the shortest drive', async () => {
	const guide = create();

	await stay(guide, {goal: Shop});
	expect([Shop, Pump].map(one => getGuide().noteOf(one))).toEqual([null, null]);
	guide.see(5, 'empty');
	guide.hearOfFuel();
	expect([Shop, Pump].map(one => getGuide().noteOf(one))).toEqual(['沒貨', '油賣完']);
	expect([guide.isBad(5), guide.isBad(8)]).toEqual([true, false]);

	// beside one behind the houses, 200 m away, and 800 m to drive; the other is 300 m down the road
	const [behind, down] = [at(200, 195), at(300, 0)];
	const choose = (): unknown => guide.pickNearest(at(200, 0), 1, [behind, down], null);

	expect(choose()).toBe(behind);
	choose();
	expect(choose()).toBe(down);
	// no signal is said on the map
	await stay(guide, {goal: Shop, hasSignal: false}, 1);
	expect(getGuide().words.note).not.toBe('');
});

test('nothing is left on the maps of other games', async () => {
	const guide = create();

	expect(getGuide()).toBeNull();
	await stay(guide, {goal: null}, 1);
	expect(getGuide()).toMatchObject({target: null, way: null, distance: ''});
	guide.clear();
	expect(getGuide()).toBeNull();
});
