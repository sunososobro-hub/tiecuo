import getPaving, {Point, straighten, TownRoad} from "~/lib/tile-processing/tile3d/taiwan/sidewalks";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

const road = (roadClass: string | null, points: Point[], halfWidth: number = 3, oneway: number = 0): TownRoad =>
	({points, halfWidth, roadClass, id: 1, oneway});
const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
const covers = (outlines: Point[][], x: number, z: number): boolean => outlines.some(o => isInsidePolygon(x, z, o));
const never = (): boolean => false;
const always = (): boolean => true;
// A row of houses 6 m behind the edge of the road, with an opening of 5 m
const row = [box(20, 109, 60, 120), box(65, 109, 110, 120)];
const main = road('secondary', [[10, 100], [120, 100]]);

test('paves from the edge of the road to the houses, over the opening between them', () => {
	const {walks, yards, kerbs} = getPaving([main], row, [], [], 600, never);

	expect(covers(walks, 40, 104)).toBe(true);
	expect(covers(yards, 40, 107)).toBe(true);
	expect(covers(yards, 62.5, 107)).toBe(true);
	expect(covers(yards, 40, 112)).toBe(false);
	expect(covers([...walks, ...yards], 40, 101)).toBe(false);
	expect(kerbs.length).toBeGreaterThan(0);
	expect(kerbs[0].every(([, z]) => Math.abs(Math.abs(z - 100) - 3.09) < 0.01)).toBe(true);
});

test('a lane has concrete but no sidewalk, open country has neither', () => {
	const lane = getPaving([road('residential', main.points)], row, [], [], 600, always);

	expect(lane.walks).toEqual([]);
	expect(lane.kerbs).toEqual([]);
	expect(covers(lane.yards, 40, 104)).toBe(true);
	// In town the lane has a shoulder where no house stands
	expect(covers(lane.yards, 40, 96)).toBe(true);
	expect(covers(getPaving([road('residential', main.points)], row, [], [], 600, never).yards, 40, 96)).toBe(false);
	expect(getPaving([main], [], [], [], 600, never)).toEqual({walks: [], yards: [], kerbs: [], medians: []});
	expect(covers(getPaving([main], [], [], [], 600, always).walks, 40, 104)).toBe(true);
});

test('stops at a side road, a crossing and a field', () => {
	const side = road('residential', [[80, 60], [80, 140]]);
	const {walks, kerbs} = getPaving([main, side], row, [], [], 600, never);

	expect(covers(walks, 80, 104)).toBe(false);
	expect(kerbs.some(k => k.some(([x]) => x > 77.3 && x < 82.7))).toBe(false);

	const bar = {line: <Point[]>[[30, 102.6], [33, 102.6]]};
	const at = (points: Point[][], x: number): boolean => points.some(k => k[0][1] > 100 && Math.min(...k.map(p => p[0])) <= x && Math.max(...k.map(p => p[0])) >= x);

	expect(at(getPaving([main], row, [], [bar], 600, never).kerbs, 31.5)).toBe(false);
	expect(covers(getPaving([main], row, [box(0, 105.5, 200, 108)], [], 600, never).yards, 40, 107)).toBe(false);
});

test('the forecourt goes on to the corner of the street, but not over a park', () => {
	const side = road('residential', [[80, 60], [80, 140]]);
	const house = [box(20, 109, 68, 120)];

	expect(covers(getPaving([main, side], house, [], [], 600, never).yards, 74, 107)).toBe(true);
	expect(covers(getPaving([main, side], house, [box(69, 105, 76, 120)], [], 600, never).yards, 74, 107)).toBe(false);
});

test('no sidewalk between the two halves of a divided road', () => {
	const other = road('secondary', [[120, 88], [10, 88]], 3, 1);
	const {walks, medians} = getPaving([{...main, oneway: 1}, other], row, [], [], 600, always);

	expect(covers(walks, 40, 95.5)).toBe(false);
	expect(medians.length).toBeGreaterThan(50);
	expect(medians.every(([, z]) => z === 97 || z === 91)).toBe(true);
	expect(covers(walks, 40, 104)).toBe(true);
	expect(covers(walks, 40, 84)).toBe(true);
});

test('a lane with a sidewalk on the map gets its kerb', () => {
	const lane = road('residential', main.points);
	const {kerbs, walks} = getPaving([lane, {...road(null, main.points, 5), isFootway: true}], row, [], [], 600, never);

	expect(kerbs.length).toBeGreaterThan(0);
	expect(covers(walks, 40, 104.5)).toBe(true);
});

test('straighten keeps the corners only', () => {
	expect(straighten([[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]])).toEqual([[0, 0], [2, 0], [2, 2]]);
});
