import {getRoadUV} from "~/lib/tile-processing/tile3d/utils";

// projected.frag reads the lanes back from the whole number of U
test('road U carries the lanes and keeps the picture', () => {
	for (const seed of [0, 5, 123456789]) {
		for (const [forward, backward] of [[1, 1], [2, 0], [8, 8], [3, 2]]) {
			const {minX, maxX} = getRoadUV(forward, backward, seed);
			const code = Math.floor(minX / 3);
			const start = code * 3 + 1;

			expect(Math.floor(maxX / 3)).toBe(code);
			expect(code % 81 % 9).toBe(forward);
			expect(Math.floor(code % 81 / 9)).toBe(backward);
			expect(minX - start).toBeCloseTo(0.5 - forward / 8 + 0.00625);
			expect(maxX - start).toBeCloseTo(0.5 + backward / 8 - 0.00625);
		}
	}
});

test('a street without a line in the middle says so', () => {
	expect(Math.floor(getRoadUV(1, 1, 7).minX / 3)).toBeLessThan(81 * 8);
	expect(Math.floor(getRoadUV(1, 1, 0, false).minX / 3)).toBeGreaterThanOrEqual(81 * 8);
});
