import {getSun} from "./daylight";

it('goes round the day without a jump: low in the evening, under the ground at night', () => {
	const degrees = (m: number): number => getSun(m).altitude * 180 / Math.PI;

	for (let m = 1; m <= 1440; m++) {
		expect(Math.abs(degrees(m) - degrees(m - 1))).toBeLessThan(0.3);
	}

	expect(degrees(17 * 60)).toBeCloseTo(14);
	expect(degrees(12 * 60)).toBeCloseTo(60);
	expect(degrees(19 * 60 + 30)).toBeLessThan(-10);
});
