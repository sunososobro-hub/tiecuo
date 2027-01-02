import {
	applyOwnRide, askedKind, canCall, createKept, createSlideRule, describeAway, findRoadside, getOffRoad, keepRide, nextKind, OwnRide, parseRide, pointTo, SlideLand
} from './ownRide';
import {createMoto, createOwnCar, createScooter, isOnRoad, Lane, RoadLine} from './traffic';
import * as config from '~/resources/config.json';

const road = (points: [number, number][], more: Partial<RoadLine> = {}): Lane => (
	{road: {points, half: 3.5, oneway: false, rank: 2, ...more} as RoadLine, length: 0, vehicles: []}
);
// runs north (+x), 20 m west of the player
const north = road([[-200, -20], [200, -20]]);

beforeEach(() => applyOwnRide(config.ownRide));

test('a vehicle comes only where nothing is at stake', () => {
	expect((['relax', 'race', 'zombie', 'infect', 'guess'] as const).map(mode => canCall(mode, false))).toEqual([true, true, false, false, false]);
	expect((['zombie', 'infect'] as const).map(mode => canCall(mode, true))).toEqual([true, false]);
	applyOwnRide({...config.ownRide, callIn: ['zombie']});
	expect([canCall('zombie', false), canCall('relax', false)]).toEqual([true, false]);
});

test('the config is taken for what makes sense, and is what the code has by itself', () => {
	const given = {...OwnRide};
	applyOwnRide();
	expect(OwnRide).toEqual(given);
	applyOwnRide({rest: -1, reach: 'far', kinds: ['boat'], callIn: 'relax'});
	expect(OwnRide).toEqual(given);
	applyOwnRide({rest: 10, kinds: ['car', 'boat', 'moto']});
	expect([OwnRide.rest, OwnRide.kinds]).toEqual([10, ['car', 'moto']]);
	expect([nextKind('car'), nextKind('moto')]).toEqual(['moto', 'car']);
});

test('the address puts one in the saddle', () => {
	expect(['?mode=relax&ride=moto', '?ride=car', '?ride=boat', '?mode=relax'].map(askedKind)).toEqual(['moto', 'car', null, null]);
});

test('it stands on the nearest road, at its right edge, the way one looks', () => {
	const place = findRoadside([north], 0, 0, 1, Math.PI / 2, 0.7, () => true);

	// heading north its right is east: nearer to the player than the middle
	expect(place.heading).toBeCloseTo(Math.PI / 2);
	expect(place.z).toBeCloseTo(-20 + 3.5 - 0.65);
	expect(Math.abs(place.x)).toBeLessThan(0.01);
	expect(isOnRoad([north.road], place.x, place.z)).toBe(true);

	const back = findRoadside([north], 0, 0, 1, -Math.PI / 2, 0.7, () => true);
	expect(Math.cos(back.heading + Math.PI / 2)).toBeCloseTo(1);
	expect(back.z).toBeCloseTo(-22.85);
	// a one-way street is not stood in the wrong way
	expect(findRoadside([road([[-200, -20], [200, -20]], {oneway: true})], 0, 0, 1, -Math.PI / 2, 0.7, () => true).heading).toBeCloseTo(Math.PI / 2);
});

test('it comes in front of the player rather than behind', () => {
	// a little farther, but where one looks
	for (const facing of [Math.PI / 2, -Math.PI / 2]) {
		expect(findRoadside([north], 1, -20, 1, facing, 0.7, ({x}) => Math.abs(x - 1) > 3).x * Math.sin(facing)).toBeGreaterThan(2);
	}

	expect(findRoadside([road([[-200, -20], [1, -20]])], 1, -20, 1, Math.PI / 2, 0.7, ({x}) => x < -2).x).toBeLessThan(-2);
});

test('no room: farther along the road; no road or only a bridge: nowhere', () => {
	const place = findRoadside([north], 0, 0, 1, Math.PI / 2, 0.7, ({x}) => Math.abs(x) > 10);
	expect(Math.abs(place.x)).toBeCloseTo(12);
	expect(findRoadside([north], 0, 300, 1, 0, 0.7, () => true)).toBeNull();
	expect(findRoadside([road([[-200, -20], [200, -20]], {isBridge: true})], 0, 0, 1, 0, 0.7, () => true)).toBeNull();
	// standing in the road: not on one's feet
	expect(Math.hypot(...Object.values(findRoadside([north], 0, -18, 1, 0, 1.8, () => true)).slice(0, 2).map((v, i) => i ? v + 18 : v))).toBeGreaterThanOrEqual(2.5);
});

describe('sliding on its side', () => {
	const land = (more: Partial<SlideLand> = {}): SlideLand => ({
		scale: 1, depth: () => 0, height: () => 0, isWater: () => false, offRoad: (x, z) => getOffRoad([north], x, z, 1), ...more
	});
	/** From the edge of the road away from it: how far it gets */
	const slide = (rule: (x: number, z: number) => boolean, from: number = -17): number => {
		let z = from;

		while (z < 50 && rule(0, z + 0.2)) {
			z += 0.2;
		}

		return z;
	};

	it('stays at the road side', () => {
		expect(slide(createSlideRule(land(), 0, -17))).toBeCloseTo(-16.5 + 2, 0);
		// out in the field already: no farther out
		expect(slide(createSlideRule(land(), 0, 5), 5)).toBe(5);
	});

	it('stops at a rail, at water, where nothing is loaded and where it goes down steeply', () => {
		expect(slide(createSlideRule(land({depth: (x, z) => Math.max(0, z + 16)}), 0, -17))).toBeCloseTo(-16, 0);
		expect(slide(createSlideRule(land({isWater: (x, z) => z > -16}), 0, -17))).toBeCloseTo(-16, 0);
		expect(slide(createSlideRule(land({height: (x, z) => z > -16 ? null : 0}), 0, -17))).toBeCloseTo(-16, 0);
		expect(slide(createSlideRule(land({height: (x, z) => z > -16 ? -(z + 16) : 0}), 0, -17))).toBeLessThan(-14.9);
	});

	it('pressed against the rail it can still slide along it', () => {
		const rule = createSlideRule(land({depth: () => 0.3}), 0, -17);
		expect([rule(1, -17), rule(2, -17)]).toEqual([true, true]);
	});
});

test('points the way one has to turn, and not at what one stands beside', () => {
	// looking north
	const me = {x: 0, z: 0, yaw: 0};
	expect(pointTo(me, {x: 20, z: 0}, 1)).toMatchObject({away: 20, turn: 0});
	expect(pointTo(me, {x: 0, z: 20}, 1).turn).toBeCloseTo(Math.PI / 2);
	expect(pointTo(me, {x: 0, z: -20}, 2).turn).toBeCloseTo(-Math.PI / 2);
	expect(pointTo(me, {x: 0, z: -20}, 2).away).toBe(10);
	expect(pointTo(me, {x: 2, z: 2}, 1)).toBeNull();
	expect(pointTo(me, {x: 9000, z: 0}, 1)).toBeNull();
	expect([describeAway(32), describeAway(1240)]).toEqual(['32 公尺', '1.2 公里']);
});

test('what is kept comes back the same', () => {
	const at = {x: 100, z: -200, heading: 1};
	const street = {...createOwnCar(3), kind: 5, paint: 1, rider: 0};

	for (const vehicle of [createMoto(4), createScooter(2), createOwnCar(9), street]) {
		const kept = parseRide(JSON.stringify(keepRide(vehicle, at)));
		const {type, kind, paint} = createKept(kept);

		expect([type, kind, paint]).toEqual([vehicle.type, vehicle.kind, vehicle.paint]);
		expect(kept).toMatchObject(at);
	}

	// a game from before there was a body
	expect(createKept({kind: 'car', color: 7})).toEqual(createOwnCar(7));
	expect(['', 'null', '{}', '{"kind":"boat","color":0,"x":0,"z":0,"heading":0}', '{"kind":"car","color":0,"x":1e9,"z":0,"heading":0}'].map(parseRide))
		.toEqual([null, null, null, null, null]);
});
