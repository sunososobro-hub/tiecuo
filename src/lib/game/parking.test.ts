import getMapmoor from "../mapmoor";
import {CarKinds} from "./cars";
import {isOverlapping} from "./footprint";
import {createParked, MappedLot, MostParked, packBays, pickParked} from "./parking";
import {getFootprint, isOnRoad, Lane, place, placeCar} from "./traffic";
import {applyTuning} from "./tuning";

const Scale = 1.1;
/** 60 by 36 meters */
const lot: MappedLot = {outline: [[100, 100], [166, 100], [166, 139.6], [100, 139.6]], buildings: [], things: []};
const bays = (one: Partial<MappedLot> = {}, roads: Parameters<typeof packBays>[1] = []): Float32Array => packBays([{...lot, ...one}], roads, Scale, getMapmoor());
const stand = (lanes: Lane[]): ReturnType<typeof getFootprint>[] => lanes.map(lane => getFootprint(lane.vehicles[0], place(lane, lane.vehicles[0], Scale, true)));
const middles = (data: Float32Array): [number, number][] => Array.from({length: data.length / 3}, (_, i) => [data[i * 3], data[i * 3 + 1]]);

beforeEach(() => applyTuning({traffic: {parkedShare: 1}}));
afterAll(() => applyTuning({}));

test('every car stands in a bay, and none in another one', () => {
	const data = bays();
	const cars = stand(createParked(data, 1000, 2000, Scale));

	expect(cars.length).toBe(data.length / 3);
	expect(cars.length).toBeGreaterThan(60);

	cars.forEach((car, i) => {
		const [x, z, nose] = data.subarray(i * 3, i * 3 + 3);
		const [dx, dz] = [(car.x - 1000 - x) / Scale, (car.z - 2000 - z) / Scale];
		const [long, wide] = [Math.abs(dx * Math.sin(nose) + dz * Math.cos(nose)), Math.abs(dx * Math.cos(nose) - dz * Math.sin(nose))];

		expect(long + car.length / 2).toBeLessThan(5.5 / 2 + 0.2);
		expect(wide + car.width / 2).toBeLessThan(2.5 / 2);
		// nose or tail first
		expect(Math.abs(Math.cos(car.heading - nose))).toBeGreaterThan(0.99);
		expect(cars.some(other => other !== car && isOverlapping(car, other, Scale))).toBe(false);
	});

	const backed = cars.filter((car, i) => Math.cos(car.heading - data[i * 3 + 2]) < 0).length / cars.length;
	expect(backed).toBeGreaterThan(0.3);
	expect(backed).toBeLessThan(0.7);
});

test('two people see the same cars, also when their models come at another time', () => {
	const first = createParked(bays(), 1000, 2000, Scale);
	const kept = CarKinds.map(({length}) => length);

	CarKinds.forEach(kind => kind.length += 1);
	const late = createParked(bays(), 1000, 2000, Scale);
	CarKinds.forEach((kind, i) => kind.length = kept[i]);

	const what = (lanes: Lane[]): number[][] => lanes.map(({vehicles: [{kind, paint}]}) => [kind, paint]);
	expect(what(late)).toEqual(what(first));
	stand(late).forEach(({x, z}, i) => {
		expect(x).toBeCloseTo(stand(first)[i].x);
		expect(z).toBeCloseTo(stand(first)[i].z);
	});
});

test('the free bays follow no pattern along a row', () => {
	applyTuning({traffic: {parkedShare: 0.5}});

	const data = bays();
	const taken = new Set(createParked(data, 1000, 2000, Scale).map(({vehicles: [{rider}]}) => rider / 3));
	const all = Array.from({length: data.length / 3}, (_, i) => taken.has(i) ? 1 : -1);

	// how alike two bays are that lie so many apart: 1 always, 0 as chance has it
	for (let apart = 1; apart <= 8; apart++) {
		const pairs = all.slice(apart).map((one, i) => one * all[i]);
		expect(Math.abs(pairs.reduce((sum, one) => sum + one, 0) / pairs.length)).toBeLessThan(0.4);
	}
});

test('as many as the settings say', () => {
	applyTuning({traffic: {parkedShare: 0.5}});
	const some = createParked(bays(), 0, 0, Scale).length / (bays().length / 3);
	expect(some).toBeGreaterThan(0.3);
	expect(some).toBeLessThan(0.7);
	applyTuning({traffic: {parkedShare: 0}});
	expect(createParked(bays(), 0, 0, Scale)).toEqual([]);
});

test('not in houses, on roads, in trees, nor in the tile next door', () => {
	const count = bays().length / 3;
	const house: [number, number][] = [[120, 90], [140, 90], [140, 120], [120, 120]];
	const beside = middles(bays({buildings: [house]}));
	expect(beside.length).toBeLessThan(count);
	// half a bay and the gap to the wall
	expect(beside.some(([x, z]) => x > 118.4 && x < 141.6 && z < 121.6)).toBe(false);

	const road = {points: <[number, number][]>[[133, 50], [133, 200]], half: 3.3};
	const off = middles(bays({}, [road]));
	expect(off.length).toBeGreaterThan(20);
	expect(off.some(([x, z]) => isOnRoad([{...road, oneway: false, rank: 0}], x, z))).toBe(false);
	// it goes over the lot, up on a deck
	expect(bays({}, [{...road, isBridge: true}]).length / 3).toBe(count);

	const [tree] = middles(bays());
	expect(bays({things: [tree]}).length / 3).toBe(count - 1);

	const over = lot.outline.map(([x, z]): [number, number] => [x - 133, z]);
	expect(middles(bays({outline: over})).every(([x]) => x > 1.2 * Scale)).toBe(true);
	expect(bays({outline: lot.outline.map(([x, z]) => [x + 700, z])})).toBeNull();
});

test('a lot with no room for a car stays empty', () => {
	expect(bays({outline: [[0, 0], [4, 0], [4, 4], [0, 4]]})).toBeNull();
	expect(packBays([], [], Scale, getMapmoor())).toBeNull();
});

test('they can be got into: one is where it is seen, before the outbreak and after it, and what was taken is gone', () => {
	const lanes = createParked(bays(), 0, 0, Scale);
	const [lane] = lanes;
	const [car] = lane.vehicles;
	const [before, after] = [placeCar(lane, car, Scale, false), placeCar(lane, car, Scale, true)];

	expect(before.x).toBeCloseTo(after.x, 3);
	expect(before.z).toBeCloseTo(after.z, 3);
	expect(before.heading).toBeCloseTo(after.heading, 3);
	// stays there when the vehicles nobody needs are left out
	expect(car.left).toBe(true);

	expect(pickParked(lanes, after.x, after.z, 300)).toHaveLength(Math.min(MostParked, lanes.length));
	expect(pickParked(lanes, after.x, after.z, 300)[0]).toBe(lane);
	lane.vehicles = [];
	expect(pickParked(lanes, after.x, after.z, 300)).not.toContain(lane);
	expect(pickParked(lanes, 5000, 5000, 300)).toEqual([]);
});
