import roundCorners from "~/lib/tile-processing/tile3d/smoothShore";
import {Point} from "~/lib/tile-processing/tile3d/shores";

const turns = (points: Point[]): number => Math.max(...points.map((b, i) => {
	const a = points[(i + points.length - 1) % points.length];
	const c = points[(i + 1) % points.length];
	const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);

	return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
}));

describe('Rounded banks', () => {
	const square: Point[] = [[0, 0], [100, 0], [100, 100], [0, 100]];

	it('has no sharp corner left', () => {
		const round = roundCorners(square, true, 1);

		expect(turns(round)).toBeLessThan(turns(square) / 2.5);
	});

	it('cuts off only little, however long the sides are', () => {
		for (const [x, z] of roundCorners(square.map(([a, b]): Point => [a * 10, b * 10]), true, 1)) {
			expect(Math.min(x, 1000 - x, z, 1000 - z)).toBeLessThan(2);
		}
	});

	it('keeps the ends of a line and what it is told to keep', () => {
		const line: Point[] = [[0, 0], [50, 0], [50, 50]];
		const round = roundCorners(line, false, 1);

		expect(round[0]).toEqual([0, 0]);
		expect(round[round.length - 1]).toEqual([50, 50]);
		expect(roundCorners(line, false, 1, () => true)).toEqual(line);
	});

	it('takes a ring that says its first point twice', () => {
		expect(roundCorners([...square, [0, 0]], true, 1)).toEqual(roundCorners(square, true, 1));
	});
});
