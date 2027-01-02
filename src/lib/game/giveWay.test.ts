import {isOverlapping} from "./footprint";
import {createAsking, giveWay, Plea, stepAsking} from "./giveWay";
import {createOwnCar, drive, getFootprint, Lane, placeCar, Vehicle} from "./traffic";

const Numbers = {after: 2.5, reach: 14, aside: 1.7};
const lane = (points: [number, number][], ...cars: number[]): Lane => ({
	road: {points, half: 3.5, oneway: true, rank: 2, kerb: 1.6}, length: Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]),
	vehicles: cars.map(s => ({...createOwnCar(0), left: false, s}))
});
const spotOf = (one: Lane, vehicle: Vehicle): ReturnType<typeof getFootprint> => getFootprint(vehicle, placeCar(one, vehicle, 1, false));
const pleaAt = (x: number, z: number, heading: number): Plea => ({x, z, heading, ...Numbers});

test('only who pushes on for a while and gets nowhere asks, and no longer once it goes on', () => {
	const asking = createAsking();
	const step = (speed: number, throttle: number, seconds: number): boolean[] => (
		Array.from({length: Math.round(seconds * 10)}, () => stepAsking(asking, Numbers, speed, throttle, 0.1))
	);

	expect(step(0, 0, 10)).not.toContain(true);
	expect(step(0.1, 1, 2)).not.toContain(true);
	// the horn sounds once
	expect(step(0.1, 1, 5).filter(Boolean)).toHaveLength(1);
	expect(asking.isAsking).toBe(true);
	step(1, 1, 5);
	expect(asking.isAsking).toBe(true);
	step(5, 1, 3.5);
	expect(asking.isAsking).toBe(false);

	// backwards too; whoever lets go has given up
	step(0, -1, 3);
	expect(asking.isAsking).toBe(true);
	step(0, 0, 3.5);
	expect(asking.isAsking).toBe(false);
});

test('two rows that face each other make room for a car between them, and close up behind it', () => {
	// one way along +z, the other back: their lanes are 3.2 m apart, a car is 1.8 m wide
	const [on, back] = [lane([[0, 0], [0, 100]], 40), lane([[3.2, 100], [3.2, 0]], 55)];
	const own = (z: number): ReturnType<typeof getFootprint> => getFootprint(createOwnCar(0), {x: 1.6, z, heading: 0});
	const isFree = (z: number): boolean => ![on, back].some(one => isOverlapping(spotOf(one, one.vehicles[0]), own(z), 1));
	const run = (plea: Plea | null, seconds: number, z: number): void => {
		for (let t = 0; t < seconds; t += 0.05) {
			[on, back].forEach(one => drive(one, 0.05, 1, null, false, [{vehicle: null, ...own(z)}], plea));
		}
	};
	const before = [on, back].map(one => one.vehicles[0].s);

	expect(isFree(42)).toBe(false);
	run(pleaAt(1.6, 33, 0), 3, 33);
	expect([on, back].map(one => one.vehicles[0].gaveWay)).toEqual([Numbers.aside, Numbers.aside]);
	expect([38, 40, 42, 44, 46].map(isFree)).toEqual([true, true, true, true, true]);
	// they wait meanwhile
	expect([on, back].map(one => one.vehicles[0].s)).toEqual(before);

	// not back into the one who is just passing
	run(null, 3, 42);
	expect(on.vehicles[0].gaveWay).toBeGreaterThan(0.3);
	expect(isFree(42)).toBe(true);

	run(null, 4, 90);
	expect([on, back].map(one => one.vehicles[0].gaveWay)).toEqual([0, 0]);
	expect(on.vehicles[0].s).toBeGreaterThan(before[0]);
});

test('one that stands across backs off as far as there is room, and who is far off does not care', () => {
	const across = lane([[-20, 10], [20, 10]], 20);
	const [car] = across.vehicles;
	const go = (room: number, plea: Plea): boolean => giveWay(car, spotOf(across, car), plea, [], () => room, 0.1, 1);

	expect(go(8, pleaAt(0, 0, 0))).toBe(true);
	expect(car.s).toBeLessThan(20);
	expect(car.gaveWay ?? 0).toBe(0);
	const {s} = car;
	expect(go(0.9, pleaAt(0, 0, 0))).toBe(false);
	// behind the one who asks it is in nobody's way
	expect(go(8, pleaAt(0, 20, 0))).toBe(false);
	expect(go(8, pleaAt(0, -40, 0))).toBe(false);
	expect(car.s).toBe(s);
});

test('without somebody who asks the traffic is as it was', () => {
	const [a, b] = [lane([[0, 0], [0, 100]], 10, 30), lane([[0, 0], [0, 100]], 10, 30)];

	for (let t = 0; t < 5; t += 0.05) {
		drive(a, 0.05, 1, null);
		drive(b, 0.05, 1, null, false, [], null);
	}

	expect(b).toEqual(a);
	expect(a.vehicles.every(one => one.gaveWay === undefined)).toBe(true);
});
