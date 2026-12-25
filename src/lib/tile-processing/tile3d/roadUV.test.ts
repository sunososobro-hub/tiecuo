import {getRoadUV} from "~/lib/tile-processing/tile3d/utils";

// projected.frag reads the lanes back from the whole number of U
test('road U carries the lanes and keeps the picture', () => {
	for (const seed of [0, 5, 123456789]) {
		for (const [forward, backward] of [[1, 1], [2, 0], [8, 8], [3, 2]]) {
			const {minX, maxX} = getRoadUV(forward, backward, seed);
			const code = Math.floor(minX);

			expect(Math.floor(maxX)).toBe(code);
			expect(code % 81 % 9).toBe(forward);
			expect(Math.floor(code % 81 / 9)).toBe(backward);
			expect(minX - code).toBeCloseTo(0.5 - forward / 8 + 0.00625);
			expect(maxX - code).toBeCloseTo(0.5 + backward / 8 - 0.00625);
		}
	}
});
