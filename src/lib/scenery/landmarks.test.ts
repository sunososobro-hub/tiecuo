import * as fs from "fs";
import * as path from "path";
import * as zlib from "zlib";
import {getFootbridgeRules, getRoadBridgeRules} from "~/app/world/bridgeRules";
import {getGameParams} from "~/app/world/worker/gameHooks";
import moveOntoDecks from "~/lib/tile-processing/tile3d/moveOntoDecks";
import getMapmoor from "~/lib/mapmoor";
import {finish} from "~/lib/steps";
import {createLand, getBends, getOwnDecks, getOwnWays, getPlace, isBelowLineLandmark, isOnLineLandmark, LandmarkMaterials, LineLandmarks, moveOntoDeck, readShapes} from "./landmarks";

jest.mock('~/resources/config.json', () => ({__esModule: true, default: jest.requireActual('../../resources/config.json')}));

const Folder = path.join(__dirname, '../../resources/landmarks');
const readJSON = (file: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8'));
const index = readJSON('src/resources/landmarks/index.json');
const rules = readJSON('tools/train/landmarks.json');
const bridge = LineLandmarks.find(({decks}) => decks);
const {x: atX, z: atZ, scale} = getPlace(bridge);
const paint = (): null => null;
const read = (name: string): ReturnType<typeof readShapes> => {
	const data = zlib.gunzipSync(fs.readFileSync(path.join(Folder, `${name}.bin.gz`)));

	return readShapes(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
};
/** Steps of half a meter along the middle of a deck, from its end to its beginning */
const walk = (deck: number[]): [number, number][] => getBends(deck).reverse().flatMap(([x, z], i, bends) => {
	const [fromX, fromZ] = bends[i - 1] ?? [x, z];
	const count = Math.max(1, Math.ceil(Math.hypot(x - fromX, z - fromZ) * 2));

	return Array.from({length: count}, (_, k): [number, number] => [
		atX + (fromX + (x - fromX) * (k + 1) / count) * scale, atZ + (fromZ + (z - fromZ) * (k + 1) / count) * scale
	]);
});

test('the shapes are those of the pinned commit, all of them, and no picture of the reference comes with them', () => {
	expect(index.source.commit).toBe(readJSON('tools/train/train.json').commit);
	expect(LineLandmarks.map(({name}) => name)).toEqual(rules.landmarks.map(({name}: {name: string}) => name));
	expect(fs.readdirSync(Folder).sort()).toEqual(['index.json', ...LineLandmarks.map(({name}) => `${name}.bin.gz`)].sort());
	expect(LineLandmarks.map(({name}) => read(name).position.length / 3)).toEqual([69966, 9780, 37002, 5406, 9726, 64974, 10920, 10008]);
	expect(bridge.decks).toHaveLength(12);
	expect(bridge.anchors).toHaveLength(8);
});

test('a file reads back as shapes around the origin, in groups one after the other', () => {
	for (const {name, reach} of LineLandmarks) {
		const {position, groups} = read(name);
		const last = groups[groups.length - 1];

		expect(last.first + last.count).toBe(position.length / 3);

		for (const {far, count} of groups) {
			expect(far).toBeLessThanOrEqual(count);
			expect(count % 3).toBe(0);
		}

		let farthest = 0;

		for (let i = 0; i < position.length; i += 3) {
			farthest = Math.max(farthest, Math.hypot(position[i], position[i + 2]));
		}

		expect(farthest).toBeLessThanOrEqual(reach);
		expect(farthest).toBeGreaterThan(reach - 1.1);
	}
});

test('the bridge stands on the land below its feet, and waits for it', () => {
	expect(createLand(bridge, () => null)).toBeNull();
	expect(getOwnDecks(bridge, () => null, paint)).toEqual([]);

	const ground = (x: number): number => (5 + (x - atX) / scale / 100) * scale;
	const land = createLand(bridge, ground);

	expect(createLand(bridge, ground).key).toBe(land.key);
	expect(createLand(bridge, x => ground(x) + 0.5).key).not.toBe(land.key);

	for (const [x, z] of bridge.anchors) {
		expect(land.at(x, z)).toBeCloseTo(5 + x / 100, 1);
	}
});

test('a hill in the way takes the deck up, without a step, and the rest stays where it is', () => {
	const hillAt = [atX + 290 * scale, atZ + 395 * scale];
	const ground = (x: number, z: number): number => 20 * Math.exp(-((x - hillAt[0]) ** 2 + (z - hillAt[1]) ** 2) / (40 * scale) ** 2) * scale;
	const flat = getOwnDecks(bridge, () => 0, paint);
	const decks = getOwnDecks(bridge, ground, paint);

	for (const {ax, ay, az, bx, by, bz} of decks) {
		expect(ay).toBeGreaterThan(ground(ax, az) - 0.01);
		expect(Math.abs(by - ay) / Math.hypot(bx - ax, bz - az)).toBeLessThan(0.45);
	}

	expect(decks.some(({ay}, i) => ay - flat[i].ay > 5 * scale)).toBe(true);
	// the main bridge
	expect(Math.max(...decks.slice(0, 45).map(({ay}, i) => Math.abs(ay - flat[i].ay)))).toBeLessThan(0.5);
});

test('one walks up every ramp and over the bridge without a step', () => {
	const {buildBridgeDecksInSteps, createDeckIndex} = getMapmoor();
	const own = getOwnDecks(bridge, () => 3 * scale, paint);
	const decks = createDeckIndex({segments: finish(buildBridgeDecksInSteps({
		tiles: [], getGround: () => 3 * scale, rules: getRoadBridgeRules(''), scale, own
	})), scale});

	for (const deck of bridge.decks) {
		const [, , endY] = getBends(deck)[getBends(deck).length - 1];
		let feet = (3 + endY) * scale;

		for (const [x, z] of walk(deck)) {
			const near = decks.getHeights(x, z).filter(top => Math.abs(top - feet) < 0.3 * scale);

			expect(near.length).toBeGreaterThan(0);
			feet = Math.max(...near);
		}

		expect(feet / scale).toBeGreaterThan(3 + getBends(deck)[0][2] - 0.1);
	}
});

test('the ways of the map that give way are off for both kinds of bridges, and come back with the landmarks turned off', () => {
	expect(getOwnWays('')).toEqual(bridge.ways);
	expect(getRoadBridgeRules('').own).toEqual(bridge.ways);
	expect(getFootbridgeRules('').own).toEqual(bridge.ways);
	expect(getRoadBridgeRules('?landmarks=0').own).toEqual([]);
});

test('a road that is drawn beside the deck runs on it, where it meets another road it stays', () => {
	const [[ax, az], [bx, bz]] = getBends(bridge.decks[5]).slice(20, 22);
	const length = Math.hypot(bx - ax, bz - az);
	const [midX, midZ] = [(ax + bx) / 2, (az + bz) / 2];
	const beside = (by: number): [number, number] => [atX + (midX - (bz - az) / length * by) * scale, atZ + (midZ + (bx - ax) / length * by) * scale];
	const away = ([x, z]: [number, number]): number => Math.hypot((x - atX) / scale - midX, (z - atZ) / scale - midZ);

	expect(moveOntoDeck(...beside(0.5))).toEqual(beside(0.5));
	expect(away(moveOntoDeck(...beside(3.5)))).toBeCloseTo(1.2);
	// another road
	expect(moveOntoDeck(...beside(9))).toEqual(beside(9));

	const corner = {x: atX, y: atZ};
	const node = ([x, z]: [number, number]): any => ({x: x - atX, y: z - atZ});
	const road = (id: number, nodes: any[]): any => ({nodes, osmReference: {type: 2, id}, descriptor: {type: 'path', pathType: 'roadway'}});
	const start = node([beside(3.5)[0], beside(3.5)[1]]);
	const other = road(1, [start, node(beside(30))]);
	const [own, same] = moveOntoDecks([road(bridge.ways[0], [start, node(beside(3.4)), node(beside(3.5))]), other], {ways: bridge.ways, moveTo: moveOntoDeck}, corner, scale);

	expect(own.nodes[0]).toBe(start);
	expect(away([own.nodes[1].x + atX, own.nodes[1].y + atZ])).toBeCloseTo(1.2);
	expect(same).toBe(other);
	expect(moveOntoDecks([other], {ways: bridge.ways, moveTo: moveOntoDeck}, corner, scale)).toEqual([other]);
});

test('nothing of the map is built or grows where a ride of the park stands', () => {
	const {isTaken, isBare} = getGameParams(false, false, null, true).hooks;

	for (const landmark of LineLandmarks.filter(({decks, outline}) => !decks && !outline)) {
		const place = getPlace(landmark);

		expect(isOnLineLandmark(place.x, place.z)).toBe(true);
		expect(isTaken(place.x, place.z)).toBe(true);
		expect(isBare(place.x, place.z)).toBe(true);
		expect(isTaken(place.x + 40, place.z)).toBe(false);
	}

	// below a bridge there are trees and houses
	expect(isOnLineLandmark(atX, atZ)).toBe(false);
	expect(getGameParams(false).hooks.ownDecks).toBeUndefined();
});

describe('the houses beside the line (#1435)', () => {
	const houses = LineLandmarks.filter(({outline}) => outline);
	const find = (name: string): (typeof LineLandmarks)[number] => houses.find(house => house.name === name);
	/** A box of the map, its middle so many meters north and east of the landmark's */
	const box = (name: string, north: number, east: number, half: number): [number, number][] => {
		const place = getPlace(find(name));

		return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): [number, number] => [
			place.x + (north + a * half) * place.scale, place.z + (east + b * half) * place.scale
		]);
	};

	test('all five are there, solid, and no name or sign of them comes along', () => {
		expect(houses.map(({name}) => name)).toEqual(['taipei_arts_centre', 'fine_arts_museum', 'expo_dome', 'expo_market', 'expo_pavilion']);
		expect(houses.every(({solid}) => solid)).toBe(true);
		expect(rules.landmarks.find(({name}: {name: string}) => name === 'fine_arts_museum').leave).toContain('北美館_館名');
	});

	test('every shape is inside the outline, and every group has a material', () => {
		for (const house of houses) {
			const {position, groups} = read(house.name);
			const {x, z, scale: meter} = getPlace(house);
			let outside = 0;

			for (let i = 0; i < position.length; i += 9) {
				const middle = [0, 2].map(axis => (position[i + axis] + position[i + 3 + axis] + position[i + 6 + axis]) / 3);

				outside += isOnLineLandmark(x + middle[0] * meter, z + middle[1] * meter) ? 0 : 1;
			}

			expect(outside).toBe(0);
			groups.forEach(({key}) => expect(key === '' || key in LandmarkMaterials).toBe(true));
		}
	});

	test('a building of the map in its place gives way, one beside it or that only touches it stays', () => {
		expect(isBelowLineLandmark(box('taipei_arts_centre', 0, 0, 20))).toBe(true);
		expect(isBelowLineLandmark(box('taipei_arts_centre', 0, 120, 20))).toBe(false);
		expect(isBelowLineLandmark(box('expo_dome', 0, 120, 30))).toBe(false);
		expect(getGameParams(false, false, null, true).hooks.isCrossed(box('expo_pavilion', 0, 0, 10))).toBe(true);
		expect(getGameParams(false).hooks.isCrossed).toBeUndefined();
	});

	test('a house is set on the highest ground below it, not on a hill beside it', () => {
		const house = find('expo_pavilion');
		const {x, scale: meter} = getPlace(house);
		const ground = (px: number): number => (px - x) / meter > house.reach + 5 ? 30 * meter : 4 * meter;

		expect(createLand(house, ground).at(0, 0)).toBeCloseTo(4);
		expect(createLand(house, () => null)).toBeNull();
	});
});
