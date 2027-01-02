import {layCast} from "~/lib/scenery/trainConcrete";
import type {Beside} from "~/lib/scenery/trainGround";

const Tile = 2.4;
type Point = [number, number, number];

const quad = (a: Point, b: Point, c: Point, d: Point): number[] => [a, b, c, a, c, d].flat();

/** Upright walls round these corners, x to the north and z to the east */
const walls = (corners: [number, number][], low: number, high: number): number[] => corners.flatMap(([x, z], i) => {
	const [nextX, nextZ] = corners[(i + 1) % corners.length];

	return quad([x, low, z], [nextX, low, nextZ], [nextX, high, nextZ], [x, high, z]);
});

const ring = (x: number, z: number, radius: number, sides: number): [number, number][] => Array.from({length: sides}, (_, i) => {
	const turn = (i + 0.3) / sides * Math.PI * 2;

	return [x + Math.cos(turn) * radius, z + Math.sin(turn) * radius];
});

const nowhere = (): null => null;

describe('concrete of the scenery train', () => {
	test('goes round a pier a whole number of times, and lies upright from its top', () => {
		for (const [radius, times] of [[1.1, 3], [0.4, 1], [0.2, 1]]) {
			const shape = new Float32Array(walls(ring(7, -3, radius, 20), -7, -1.5));
			const uv = layCast(shape, Tile, nowhere);
			let round = 0;

			for (let i = 0; i < shape.length / 3; i++) {
				expect(uv[i * 2 + 1]).toBeCloseTo((-1.5 - shape[i * 3 + 1]) / Tile, 4);
			}

			// the first two corners of each side, the whole way round
			for (let i = 0; i < shape.length / 3; i += 6) {
				round += uv[i * 2 + 2] - uv[i * 2];
				expect(Math.abs(uv[i * 2 + 2] - uv[i * 2])).toBeCloseTo(times / 20, 3);
			}

			expect(Math.abs(round)).toBeCloseTo(times, 3);
		}
	});

	test('has the middle of a face of a square column between two joints, whichever way it is turned', () => {
		for (const turn of [0, 0.3, 1.2]) {
			const corners = [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]].map(([x, z]): [number, number] => [
				20 + x * Math.cos(turn) - z * Math.sin(turn), 5 + x * Math.sin(turn) + z * Math.cos(turn)
			]);
			const uv = layCast(new Float32Array(walls(corners, 0, 4)), Tile, nowhere);

			for (let i = 0; i < uv.length; i += 12) {
				const across = [0, 1, 2, 3, 4, 5].map(k => uv[i + k * 2]);

				expect((Math.min(...across) + Math.max(...across)) / 2).toBeCloseTo(0.5, 3);
				expect(Math.max(...across) - Math.min(...across)).toBeCloseTo(1.2 / Tile, 3);
			}
		}
	});

	test('goes on from one girder to the next round a bend', () => {
		// a circle of 300 m to the left of which a girder stands, in pieces of ten meters
		const find = (x: number, z: number): Beside => {
			const turn = Math.atan2(z, x);

			return {d: turn * 300, right: 300 - Math.hypot(x, z), north: -Math.sin(turn), east: Math.cos(turn)};
		};
		const at = (i: number): [number, number] => [Math.cos(i / 30) * 296, Math.sin(i / 30) * 296];
		const pieces = [0, 1, 2].map(i => new Float32Array(quad([at(i)[0], -1, at(i)[1]], [at(i + 1)[0], -1, at(i + 1)[1]], [at(i + 1)[0], 0, at(i + 1)[1]], [at(i)[0], 0, at(i)[1]])));
		const [a, b] = pieces.map(piece => layCast(piece, Tile, find));

		expect(a[2]).toBeCloseTo(b[0], 4);
		expect(a[2] - a[0]).toBeCloseTo(10 / Tile, 3);
		expect(a[1]).toBeCloseTo(1 / Tile, 4);
	});

	test('no corner is left without a place', () => {
		const top = quad([0, 1, 0], [4, 1, 0], [4, 1, 2], [0, 1, 2]);
		const uv = layCast(new Float32Array([...walls([[0, 0], [4, 0], [4, 2], [0, 2]], 0, 1), ...top]), Tile, nowhere);

		expect(uv.every(Number.isFinite)).toBe(true);
		expect(uv[uv.length - 2] * Tile).toBeCloseTo(2, 4);
	});
});
