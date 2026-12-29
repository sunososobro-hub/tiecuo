import {feedFamily, isHungry, mealsADay, parkingSpot, standingSpots} from "./family";

test('each of them eats from what is put away as much as the player does', () => {
	const table = {owed: 0};
	const stash = {meals: 10, water: 0, medicine: 0};
	let eaten = 0;

	for (let second = 0; second < 300; second++) {
		eaten += feedFamily(table, stash, 2, 1, 100);
	}

	expect(eaten).toBe(Math.floor(2 * 3 * mealsADay()));
	expect(stash.meals).toBe(10 - eaten);
	expect(isHungry(table, stash)).toBe(false);
});

test('with nothing put away they go hungry, and do not make up for days of it', () => {
	const table = {owed: 0};
	const stash = {meals: 0, water: 0, medicine: 0};
	feedFamily(table, stash, 2, 1000, 100);

	expect(isHungry(table, stash)).toBe(true);
	stash.meals = 9;
	expect(feedFamily(table, stash, 2, 0, 100)).toBe(2);
});

test('they stand apart from each other, only where there is room', () => {
	const home = {x: 100, z: 200};
	const spots = standingSpots(home, 3, x => x > home.x, 1);

	expect(spots).toHaveLength(3);

	for (const [i, {x, z}] of spots.entries()) {
		expect(x).toBeGreaterThan(home.x);

		for (const other of spots.slice(i + 1)) {
			expect(Math.hypot(other.x - x, other.z - z)).toBeGreaterThan(0.9);
		}
	}

	expect(standingSpots(home, 3, () => false, 1)).toEqual([]);
});

test('parked along the wall, outside, beside the door and off the road when it can be', () => {
	// the house is to the east of its door
	const door = {x: 0, z: 0, inX: 1, inZ: 0};
	const outside = (x: number): boolean => x < 0;
	const spot = parkingSpot(door, 'car', outside, () => false, 1);

	expect(spot.x).toBeLessThan(0);
	expect(Math.abs(spot.z)).toBeGreaterThan(2.3 + 0.5);
	expect(Math.abs(Math.sin(spot.heading))).toBeLessThan(1e-9);
	expect(parkingSpot(door, 'car', outside, x => x > -2, 1).x).toBeLessThanOrEqual(-2);
	expect(parkingSpot(door, 'scooter', () => false, () => false, 1)).toBe(null);
});
