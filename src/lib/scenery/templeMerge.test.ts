import * as fs from 'fs';
import * as path from 'path';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import {getFirstPiece, mergePlaced} from "./templeMerge";

const read = (name: string): GLBGeometry => {
	const data = fs.readFileSync(path.join(__dirname, '../../resources/models', `${name}.glb`));

	return parseGLB(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
};

describe('the models of the temple put together', () => {
	it('draws the same picture of two files once, and every triangle of every copy', () => {
		const wall = read('hall_wall');
		const plinth = read('hall_plinth');
		const merged = mergePlaced([{glb: wall, at: [0, 0, 0]}, {glb: wall, at: [5, 0, 0]}, {glb: plinth, at: [0, 0, 0]}]);

		// stone and brick: the plinth is of the same stone as the foot of the wall
		expect(merged).toHaveLength(2);
		expect(merged.reduce((sum, one) => sum + one.indices.length, 0)).toBe(wall.indices.length * 2 + plinth.indices.length);
	});

	it('turns, scales and moves a copy', () => {
		const glb = read('hall_wall');
		const points = (ry: number, scale: number[]): number[][] => {
			const [first] = mergePlaced([{glb, at: [10, 1, 20], ry, scale}]);

			return [0, 1, 2].map(k => {
				const values = Array.from(first.position).filter((_, i) => i % 3 === k);

				return [Math.min(...values), Math.max(...values)];
			});
		};
		const [x, y, z] = points(Math.PI / 2, [2, 0.5, 1]);
		const [width, height, depth] = points(0, [1, 1, 1]);

		expect(z[1] - z[0]).toBeCloseTo((width[1] - width[0]) * 2);
		expect(y[1] - y[0]).toBeCloseTo((height[1] - height[0]) / 2);
		expect(x[1] - x[0]).toBeCloseTo(depth[1] - depth[0]);
		expect((x[0] + x[1]) / 2).toBeCloseTo(10, 0);
	});

	// #1033: which way up a block landed is what the words say
	it('throws one block of the pair, flat side underneath', () => {
		const pair = read('moon_blocks');
		const one = getFirstPiece(pair);
		let [down, up, low, high] = [0, 0, Infinity, -Infinity];

		expect(one.indices.length).toBe(pair.indices.length / 2);

		for (let i = 0; i < one.indices.length; i += 3) {
			const [a, b, c] = [0, 1, 2].map(k => Array.from(one.position.subarray(one.indices[i + k] * 3, one.indices[i + k] * 3 + 3)));
			const u = b.map((v, k) => v - a[k]);
			const w = c.map((v, k) => v - a[k]);
			const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
			const area = Math.hypot(...normal);

			if (area && normal[1] / area < -0.97) {
				down += area;
			} else if (area && normal[1] / area > 0.97) {
				up += area;
			}

			low = Math.min(low, a[1], b[1], c[1]);
			high = Math.max(high, a[1], b[1], c[1]);
		}

		expect(down).toBeGreaterThan(up * 3);
		expect(low).toBeCloseTo(0);
		expect(high).toBeCloseTo(0.019, 2);
	});
});
