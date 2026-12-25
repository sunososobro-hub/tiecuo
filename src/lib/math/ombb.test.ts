import {CalcConvexHull, ComputeOMBB, Vector} from "./OMBB";

const hull = (points: number[][]): Vector[] => CalcConvexHull(points.map(([x, y]) => new Vector(x, y)));

test('two corners a hair apart do not make the hull go around forever', () => {
	const gaps = [0, 1e-12, 1e-9, 1e-7, 1e-5, 1e-4, 0.002];

	for (const gap of gaps) {
		for (let turn = 0; turn < 60; turn++) {
			const cos = Math.cos(turn / 60 * Math.PI * 2);
			const sin = Math.sin(turn / 60 * Math.PI * 2);
			const points = [[0, 0], [gap, gap], [9, 0], [9, 5], [9 - gap, 5], [4, 5 + gap], [0, 5], [0, 5 - gap]]
				.map(([x, y]) => [300 + x * cos - y * sin, 200 + x * sin + y * cos]);
			const corners = hull(points);

			expect(corners.length).toBeGreaterThanOrEqual(4);
			expect(corners.length).toBeLessThanOrEqual(points.length);
			expect(ComputeOMBB(corners)).toHaveLength(4);
		}
	}
});
