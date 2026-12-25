import {isSanheyuan} from "~/lib/tile-processing/tile3d/taiwan/sanheyuan";

type Point = [number, number];

// 18 m wide, 14 m deep, a yard of 8 x 9 m
const u: Point[] = [[0, 0], [18, 0], [18, 14], [13, 14], [13, 5], [5, 5], [5, 14], [0, 14]];
const turn = (points: Point[], a: number): Point[] =>
	points.map(([x, z]) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)]);

describe('isSanheyuan', () => {
	it('knows a U whichever way it faces', () => {
		for (const a of [0, 0.6, Math.PI / 2, Math.PI, -2]) {
			expect(isSanheyuan(turn(u, a))).toBe(true);
			expect(isSanheyuan(turn(u, a).reverse())).toBe(true);
		}
	});

	it('leaves blocks, L shapes and sheds alone', () => {
		expect(isSanheyuan([[0, 0], [18, 0], [18, 14], [0, 14]])).toBe(false);
		expect(isSanheyuan([[0, 0], [18, 0], [18, 5], [5, 5], [5, 14], [0, 14]])).toBe(false);
		expect(isSanheyuan(u.map(([x, z]) => [x / 3, z / 3]))).toBe(false);
		expect(isSanheyuan(u.map(([x, z]) => [x * 3, z * 3]))).toBe(false);
	});
});
