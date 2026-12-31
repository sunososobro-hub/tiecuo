import {getBayPad} from "~/lib/tile-processing/tile3d/taiwan/bayPad";

it('covers the bay and the gap to the road, closed', () => {
	const pad = getBayPad((across, along) => [across, along], 1, 2, 0.3);

	expect(pad[0]).toEqual(pad[pad.length - 1]);
	expect(Math.min(...pad.map(p => p[0]))).toBeLessThan(-0.5);
	expect(Math.max(...pad.map(p => p[0]))).toBeGreaterThan(0.5);
	expect(Math.min(...pad.map(p => p[1]))).toBeCloseTo(-1.3);
	expect(Math.max(...pad.map(p => p[1]))).toBeGreaterThan(1);
});
