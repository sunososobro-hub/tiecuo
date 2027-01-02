// Motorway traffic (#1438). The roads in highway.roads.json are real ones, cut from the map: the interchange of Yangmei and the
// viaducts at Yuanshan, © OpenStreetMap contributors (ODbL)
import {CarKinds, getRoadRank, RoadRank} from './cars';
import {isOverlapping} from './footprint';
import HighwayTraffic, {clipLine, getCruise, getSafeSpeed, HighwayTile, Stretch} from './highway';
import * as Real from './highway.roads.json';
import type {Level} from './laneTraffic';
import {createLane, createOwnCar, createVehicle, getFootprint, getHighway, packRoads, place, placeCar, Placed, RoadLine, unpackRoads, Vehicle} from './traffic';
import {applyTuning, Tuning} from './tuning';

const Size = 611.4962158203125;
const Step = 1 / 20;
const nobody = (): Level => ({person: null, others: []});
const createRandom = (seed: number = 7): (() => number) => {
	let last = seed;

	return (): number => (last = last * 16807 % 2147483647) / 2147483647;
};

const main = (points: [number, number][], more: Partial<RoadLine> = {}): RoadLine => ({
	points, half: 6, oneway: true, rank: RoadRank.Main, highway: 'main', ...more
});
/** One big tile, or several side by side along x */
const tile = (roads: RoadLine[], x: number = -5000, size: number = 10000): HighwayTile => ({getRoads: () => roads, x, z: -size / 2, size});
const start = (tiles: HighwayTile[], x: number, reach: number = 180, isThere: () => boolean = (): boolean => true): HighwayTraffic => {
	const traffic = new HighwayTraffic(createRandom());

	traffic.look(tiles, x, 0, reach, 1, false, isThere);

	return traffic;
};
/** Only this one on the road */
const only = (traffic: HighwayTraffic, s: number, kind: string = 'sedan_body'): {stretch: Stretch; vehicle: Vehicle} => {
	traffic.near.forEach(one => one.vehicles = []);

	const [stretch] = traffic.near;
	const at = CarKinds.findIndex(({body}) => body === kind);
	const vehicle: Vehicle = {...createOwnCar(0), kind: at, length: CarKinds[at].length, s, aside: stretch.aside};

	stretch.vehicles = [vehicle];

	return {stretch, vehicle};
};

test('motorways and ramps come through the flat numbers', () => {
	const roads = [main([[0, 0], [10, 0]]), main([[0, 0], [10, 0]], {highway: 'ramp', isBridge: true}), main([[0, 0], [10, 0]], {highway: undefined, hasLanes: true})];

	expect(unpackRoads(packRoads(roads)).map(({highway, isBridge, hasLanes}) => [highway, isBridge, hasLanes])).toEqual([
		['main', undefined, undefined], ['ramp', true, undefined], [undefined, undefined, true]
	]);
	expect(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary'].map(getHighway)).toEqual(['main', 'ramp', undefined, undefined, undefined]);
});

test('not one scooter or motorcycle in thousands on a motorway, in the mountains either, and more trucks than in town', () => {
	const isTruck = ({type, kind}: Vehicle): boolean => type === 'car' && /^truck/.test(CarKinds[kind].body);
	const all = (['main', 'ramp'] as const).flatMap(highway => [true, false].flatMap(isMountain => (
		createLane(main([[0, 0], [60000, 0]], {highway}), 1, isMountain).vehicles
	)));
	const late = Array.from({length: 1000}, (_, i) => createVehicle(RoadRank.Main, false, createRandom(i + 1), i, true, true));
	const town = createLane(main([[0, 0], [60000, 0]], {highway: undefined}), 1).vehicles.filter(({type}) => type === 'car');
	const share = (some: Vehicle[]): number => some.filter(isTruck).length / some.length;

	expect(all.length).toBeGreaterThan(4000);
	expect([...all, ...late].every(({type}) => type === 'car')).toBe(true);
	expect(share(all)).toBeGreaterThan(share(town) * 1.5);
	expect(all.some(({kind}) => CarKinds[kind].body === 'coach')).toBe(true);
});

test('about 90 to 100 km/h, big ones slower, 50 on a ramp; config.json changes it', () => {
	const speeds = (highway: 'main' | 'ramp', body: string): number[] => Array.from({length: 100}, (_, rider) => (
		getCruise(highway, {...createOwnCar(0), kind: CarKinds.findIndex(one => one.body === body), rider}) * 3.6
	));

	expect(Math.min(...speeds('main', 'sedan_body'))).toBeGreaterThan(89);
	expect(Math.max(...speeds('main', 'sedan_body'))).toBeLessThan(101);
	expect(Math.max(...speeds('main', 'coach'))).toBeLessThan(89);
	expect(Math.min(...speeds('ramp', 'sedan_body'))).toBeGreaterThan(46);
	expect(Math.max(...speeds('ramp', 'sedan_body'))).toBeLessThan(54);

	applyTuning({traffic: {motorwaySpeed: 20}});
	expect(Math.max(...speeds('main', 'sedan_body'))).toBeLessThan(76);
	applyTuning();
});

test('the line of a road is cut at the border of its tile', () => {
	expect(clipLine([[-10, 5], [20, 5], [20, 30]], 0, 0, 10)).toEqual([[[0, 5], [10, 5]]]);
	expect(clipLine([[1, 1], [5, 1], [5, 9]], 0, 0, 10)).toEqual([[[1, 1], [5, 1], [5, 9]]]);
	expect(clipLine([[1, 1], [1, 20], [5, 20], [5, 1]], 0, 0, 10)).toEqual([[[1, 1], [1, 10]], [[5, 10], [5, 1]]]);
	expect(clipLine([[20, 1], [30, 1]], 0, 0, 10)).toEqual([]);
});

test.each(['sedan_body', 'coach'])('a %s at full speed stops before somebody on the road, and drives on when they are gone', body => {
	const traffic = start([tile([main([[-1000, 0], [1000, 0]])])], 0);
	const {stretch, vehicle} = only(traffic, 800, body);
	const person = {x: 0, z: stretch.aside};
	let last = vehicle.s;
	let speed = 0;
	let brake = 0;

	for (let i = 0; i < 20 / Step; i++) {
		traffic.drive(Step, 1, true, () => ({person, others: []}));
		brake = Math.max(brake, (speed - (vehicle.s - last) / Step) / Step);
		speed = (vehicle.s - last) / Step;
		last = vehicle.s;
	}

	expect(speed).toBeLessThan(0.05);
	expect(vehicle.s + vehicle.length / 2).toBeLessThan(1000 - 2.9);
	expect(vehicle.s + vehicle.length / 2).toBeGreaterThan(1000 - 5);
	// it saw them from far enough away to brake as one does
	expect(brake).toBeLessThan(Tuning.traffic.motorwayBrake * 1.1);

	// beside the road, or up on a bridge over it, nobody is in the way
	traffic.drive(1, 1, true, nobody);
	traffic.drive(1, 1, true, () => ({person: {x: person.x, z: 9}, others: []}));
	expect(vehicle.s).toBeGreaterThan(last + 1);
});

test('somebody who steps out right before a car is not run over', () => {
	for (const ahead of [4, 8, 15, 30, 60]) {
		const traffic = start([tile([main([[-1000, 0], [1000, 0]])])], 0);
		const {stretch, vehicle} = only(traffic, 900);
		const at = vehicle.s + vehicle.length / 2 + ahead;

		for (let i = 0; i < 20 / Step; i++) {
			traffic.drive(Step, 1, true, () => ({person: {x: at - 1000, z: stretch.aside}, others: []}));
		}

		expect(vehicle.s + vehicle.length / 2).toBeLessThan(at);
	}
});

test('the ones behind stop too when one before them stops, and nobody gets into another', () => {
	const traffic = start([tile([main([[-1000, 0], [1000, 0]])])], 0);
	const [stretch] = traffic.near;
	const count = stretch.vehicles.length;
	const person = {x: 0, z: stretch.aside};

	expect(count).toBeGreaterThan(30);

	for (let i = 0; i < 60 / Step; i++) {
		if (i % 20 === 0) {
			traffic.look([tile([])], 0, 0, 180, 1, false, () => true);
		}

		traffic.drive(Step, 1, true, () => ({person, others: []}));

		const row = [...stretch.vehicles].sort((a, b) => a.s - b.s);

		row.slice(1).forEach((one, n) => expect(one.s - row[n].s - (one.length + row[n].length) / 2).toBeGreaterThan(2.9));
	}

	const waiting = stretch.vehicles.filter(({s}) => s < 1000 && s > 850).map(({s}) => s);

	expect(waiting.length).toBeGreaterThan(8);
	traffic.drive(Step, 1, true, () => ({person, others: []}));
	expect(stretch.vehicles.filter(({s}) => s < 1000 && s > 850).map(({s}) => s).every((s, i) => s - waiting[i] < 0.01)).toBe(true);
});

test('a car somebody has left on the road is in the way, one that is driven along is followed', () => {
	const traffic = start([tile([main([[-1000, 0], [1000, 0]])])], 0);
	const {stretch, vehicle} = only(traffic, 800);
	const other = createOwnCar(3);
	let x = 0;
	const others = (): Level => ({person: {x, z: stretch.aside}, others: [{vehicle: other, ...getFootprint(other, {x, z: stretch.aside, heading: Math.PI / 2})}]});

	for (let i = 0; i < 20 / Step; i++) {
		traffic.drive(Step, 1, false, others);
	}

	expect(vehicle.s + vehicle.length / 2).toBeLessThan(1000 - other.length / 2 - 2.9);

	// off it goes, at 72 km/h
	for (let i = 0; i < 25 / Step; i++) {
		x += 20 * Step;
		traffic.drive(Step, 1, false, others);
	}

	const gap = 1000 + x - vehicle.s - (vehicle.length + other.length) / 2;

	expect(gap).toBeGreaterThan(3);
	expect(gap).toBeLessThan(40);
});

test('at the border of a tile that is not here yet they wait, then drive on into it', () => {
	const whole: [number, number][] = [[-1000, 0], [1000, 0]];
	const [west, east] = [-1000, 50].map((x, i): HighwayTile => ({getRoads: () => [main(whole)], x, z: -525 * (i + 1), size: 1050 * (i + 1)}));
	const traffic = start([west], 0);
	const {stretch, vehicle} = only(traffic, 900);

	expect(stretch.length).toBeCloseTo(1050);

	for (let i = 0; i < 20 / Step; i++) {
		traffic.drive(Step, 1, true, nobody);
	}

	expect(vehicle.s + vehicle.length / 2).toBeLessThan(1050.01);
	expect(vehicle.s).toBeGreaterThan(1040);

	traffic.look([west, east], 0, 0, 180, 1, false, () => true);

	let at = placeCar(stretch, vehicle, 1, false);

	for (let i = 0; i < 6 / Step; i++) {
		const on = traffic.near.find(({vehicles}) => vehicles.includes(vehicle));

		traffic.drive(Step, 1, true, nobody);

		const now = placeCar(traffic.near.find(({vehicles}) => vehicles.includes(vehicle)) ?? on, vehicle, 1, false);

		expect(Math.hypot(now.x - at.x, now.z - at.z)).toBeLessThan(27.8 * Step + 0.01);
		at = now;
	}

	expect(at.x).toBeGreaterThan(70);
});

test('they stop before a bridge whose deck is not here yet', () => {
	let isHere = false;
	const roads = [main([[-1000, 0], [50, 0]]), main([[50, 0], [1000, 0]], {isBridge: true})];
	const traffic = new HighwayTraffic(createRandom());
	const look = (): void => traffic.look([tile(roads)], 0, 0, 180, 1, false, ({road}) => !road.isBridge || isHere);

	look();

	const {vehicle} = only(traffic, 900);

	for (let i = 0; i < 20 / Step; i++) {
		traffic.drive(Step, 1, true, nobody);
	}

	expect(vehicle.s + vehicle.length / 2).toBeLessThan(1050.01);
	isHere = true;
	look();

	for (let i = 0; i < 8 / Step; i++) {
		traffic.drive(Step, 1, true, nobody);
	}

	expect(traffic.near.find(({vehicles}) => vehicles.includes(vehicle)).road.isBridge).toBe(true);
});

test('behind the camera, where no tiles are loaded, they drive off and come in at the border', () => {
	// two ways, and only the tile to the east: who looks there sees no jam grow into the picture, nor the road run empty
	const count = (isSeen: (x: number) => boolean): {standing: number; all: number} => {
		const here = {getRoads: () => [main([[3000, 0], [-3000, 0]]), main([[-3000, 20], [3000, 20]])], x: -20, z: -4000, size: 8000};
		const traffic = new HighwayTraffic(createRandom());

		for (let i = 0; i < 60 / Step; i++) {
			if (i % 20 === 0) {
				traffic.look([here], 0, 0, 180, 1, false, () => true, isSeen);
			}

			traffic.drive(Step, 1, true, nobody);
		}

		const get = (): Vehicle[] => traffic.near.flatMap(stretch => stretch.vehicles.filter(vehicle => placeCar(stretch, vehicle, 1, false).x < 180));
		const before = new Map(get().map(vehicle => [vehicle, vehicle.s]));

		traffic.drive(Step, 1, true, nobody);

		return {all: before.size, standing: get().filter(vehicle => vehicle.s - before.get(vehicle) < 0.1).length};
	};
	const [seen, unseen] = [count(() => true), count(x => x > 0)];

	expect(seen.standing).toBeGreaterThan(10);
	expect(unseen.standing).toBe(0);
	expect(unseen.all).toBeGreaterThan(5);
});

test('a ramp that ends before one\'s eyes does not fill up', () => {
	const count = (end: number): number => {
		const road = tile([main([[-1000, 0], [end, 0]], {highway: 'ramp', half: 2})]);
		const traffic = start([road], 0);
		const [stretch] = traffic.near;

		stretch.vehicles = [];

		for (let i = 0; i < 100 / Step; i++) {
			if (i % 20 === 0) {
				traffic.look([road], 0, 0, 180, 1, false, () => true);
			}

			traffic.drive(Step, 1, true, nobody);
		}

		return stretch.vehicles.length;
	};

	expect(count(50)).toBe(0);
	expect(count(1000)).toBeGreaterThan(15);
});

test('after the outbreak they stand in their lane, not at the side of the road', () => {
	const lane = createLane(main([[0, 0], [5000, 0]]), 1);

	for (const vehicle of lane.vehicles.filter(({left}) => left)) {
		expect(place(lane, {...vehicle, aside: 1.5}, 1, true).z).toBeCloseTo(1.5);
	}
});

test('the safe speed: none without room, and with the same speed ahead only the seconds in between', () => {
	expect(getSafeSpeed(0, 0)).toBe(0);
	expect(getSafeSpeed(-5, 0)).toBe(0);
	expect(getSafeSpeed(25 * Tuning.traffic.motorwayGap, 25)).toBeCloseTo(25);
	expect(getSafeSpeed(1000, 0)).toBeGreaterThan(27);
});

type One = Placed & {vehicle: Vehicle; stretch: Stretch};

describe.each(Object.entries(Real as unknown as Record<string, Record<string, [string, number, number, number[]][]>>))('%s', (_, tiles) => {
	const names = Object.keys(tiles).map(key => key.split('_').map(Number));
	const [minX, maxY] = [Math.min(...names.map(([x]) => x)), Math.max(...names.map(([, y]) => y))];
	const scale = 1.1;
	// x is north and z east, as in the game
	const all = names.map(([x, y]): HighwayTile => {
		const [cornerX, cornerZ] = [(maxY - y) * Size, (x - minX) * Size];

		return {
			x: cornerX, z: cornerZ, size: Size,
			getRoads: () => tiles[`${x}_${y}`].map(([roadClass, half, oneway, flat]) => ({
				points: Array.from({length: flat.length / 2}, (__, i): [number, number] => [cornerX + flat[i * 2], cornerZ + flat[i * 2 + 1]]),
				half, oneway: oneway === 1, rank: getRoadRank(roadClass), highway: getHighway(roadClass)
			}))
		};
	});
	const middle = Size * 1.5;
	const reach = 180 * scale;

	test('for a minute nobody jumps, comes or goes in sight or drives through another one', () => {
		const traffic = new HighwayTraffic(createRandom());
		const isSeen = ({x, z}: {x: number; z: number}): boolean => Math.hypot(x - middle, z - middle) < reach;
		const get = (): One[] => traffic.near.flatMap(stretch => stretch.vehicles.map(vehicle => (
			{stretch, vehicle, ...placeCar(stretch, vehicle, scale, false)}
		)));
		const faults: string[] = [];
		const counts: number[] = [];
		const speeds: number[] = [];
		let last = new Map<Vehicle, One>();

		for (let i = 0; i < 60 / Step; i++) {
			if (i % 20 === 0) {
				traffic.look(all, middle, middle, reach, scale, false, () => true);
			}

			traffic.drive(Step, scale, true, nobody);

			const now = get();
			const next = new Map(now.map(one => [one.vehicle, one]));
			const seen = now.filter(isSeen);

			counts.push(seen.filter(({stretch}) => stretch.road.highway === 'main').length);

			for (const [vehicle, was] of last) {
				const is = next.get(vehicle);

				if (!is) {
					faults.push(...isSeen(was) ? [`gone in sight at ${was.x},${was.z}`] : []);
					continue;
				}

				const meters = Math.hypot(is.x - was.x, is.z - was.z) / scale;

				if (isSeen(is) && is.stretch.road.highway === 'main') {
					speeds.push(meters / Step);
				}

				if (meters > 28 * Step * 1.2 + 0.05) {
					faults.push(`jumped ${meters} m at ${is.x},${is.z}`);
				}
			}

			for (const one of now) {
				if (!last.has(one.vehicle) && i > 0 && isSeen(one)) {
					faults.push(`came in sight at ${one.x},${one.z}`);
				}
			}

			// the decks of an interchange lie over each other: only those that follow each other
			for (let a = 0; i % 10 === 0 && a < seen.length; a++) {
				for (const other of seen.slice(a + 1)) {
					const [mine, theirs] = [seen[a].stretch, other.stretch];
					const isLine = mine === theirs || mine.next === theirs || theirs.next === mine || touches(mine, theirs);

					if (isLine && Math.cos(seen[a].heading - other.heading) > 0.5 &&
						isOverlapping(getFootprint(seen[a].vehicle, seen[a]), getFootprint(other.vehicle, other), scale)) {
						faults.push(`in each other at ${other.x},${other.z}`);
					}
				}
			}

			last = next;
		}

		expect(faults).toEqual([]);
		expect([...last.keys()].every(({type}) => type === 'car')).toBe(true);
		// the road stays as full as it began, and it flows
		expect(counts[0]).toBeGreaterThan(8);
		expect(counts.slice(-200).reduce((sum, count) => sum + count, 0) / 200).toBeGreaterThan(counts[0] * 0.6);
		expect(speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length * 3.6).toBeGreaterThan(75);
	});
});

/** One begins where the other begins or ends */
const touches = (a: Stretch, b: Stretch): boolean => [a, b].flatMap(({road: {points}}) => [points[0], points[points.length - 1]])
	.some(([x, z], i, ends) => ends.some(([ox, oz], n) => i < 2 && n >= 2 && Math.hypot(x - ox, z - oz) < 1));
