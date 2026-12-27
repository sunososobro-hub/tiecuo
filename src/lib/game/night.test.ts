import {isNight} from "./night";
import {clock, DAY, minutes, secondsAt, START} from "../../street/story";

it('opens in the evening, is dark after a minute and for most of the day', () => {
	expect(clock(0)).toBe('第 1 天 17:00');
	expect(isNight(0, DAY)).toBe(false);
	expect(clock(56)).toBe('第 1 天 18:33');
	expect(isNight(56, DAY)).toBe(true);

	let dark = 0;

	for (let t = 0; t < DAY; t++) {
		dark += isNight(t, DAY) ? 1 : 0;
	}

	expect(dark / DAY).toBeCloseTo(0.6, 1);
});

it('runs without a jump, and can be read back', () => {
	for (let t = 0.5; t < DAY * 2; t += 0.5) {
		const step = (minutes(t) - minutes(t - 0.5) + 1440) % 1440;

		expect(step).toBeGreaterThan(0);
		expect(step).toBeLessThan(15);
	}

	for (const m of [0, 6 * 60, 12 * 60, START, 18 * 60 + 30, 23 * 60]) {
		expect(minutes(secondsAt(m))).toBeCloseTo(m, 6);
	}
});
