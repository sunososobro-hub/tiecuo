import {startOnRoad} from "./startOnRoad";
import type {Lane} from "./traffic";

const lane = (points: [number, number][]): Lane => ({road: {points, half: 4}, length: 100, vehicles: []} as unknown as Lane);

test('a drive begins on the nearest road, on its right, heading along it', () => {
	const found = startOnRoad([lane([[0, 50], [100, 50]]), lane([[0, 10], [100, 10]])], 30, 0, 1);

	expect(found.heading).toBeCloseTo(Math.PI / 2);
	expect(found.x).toBeCloseTo(30);
	// heading east, the right hand side is south
	expect(found.z).toBeCloseTo(12);
});

test('no road within reach', () => {
	expect(startOnRoad([lane([[0, 500], [100, 500]])], 0, 0, 1)).toBeNull();
	expect(startOnRoad([], 0, 0, 1)).toBeNull();
});

test('it goes the way one looks, on the right hand side of that way; a one way road stays one (#1335)', () => {
	const both = lane([[0, 10], [100, 10]]);
	const back = startOnRoad([both], 30, 0, 1, -Math.PI / 2 + 0.4);

	expect(back.heading).toBeCloseTo(-Math.PI / 2);
	// heading west, the right hand side is north
	expect(back.z).toBeCloseTo(8);
	expect(startOnRoad([both], 30, 0, 1, Math.PI / 2 - 0.4).heading).toBeCloseTo(Math.PI / 2);

	both.road.oneway = true;
	expect(startOnRoad([both], 30, 0, 1, -Math.PI / 2).heading).toBeCloseTo(Math.PI / 2);
});
