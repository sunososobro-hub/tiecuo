import {BodycamMotion, stepExposure} from "./bodycamMotion";

describe('bodycam', () => {
	it('is still while one stands, and settles after a shot', () => {
		const motion = new BodycamMotion();

		motion.update(0.016, 0, 0, 0, false);
		motion.update(0.016, 0, 0, 0, false);
		expect(Math.abs(motion.y) + Math.abs(motion.roll)).toBe(0);
		motion.update(0.016, 0, 0, 0, true);
		expect(motion.y).not.toBe(0);

		for (let i = 0; i < 120; i++) {
			motion.update(0.016, 0, 0, 0, false);
		}

		expect(Math.abs(motion.y)).toBeLessThan(1e-4);
	});

	it('takes about a second to get used to the light', () => {
		let gain = stepExposure(1, true, false, 1, 0.016);

		expect(gain).toBeGreaterThan(2);

		for (let i = 0; i < 60; i++) {
			gain = stepExposure(gain, false, false, 1, 0.016);
		}

		expect(gain).toBeLessThan(1.1);
		expect(stepExposure(1, false, true, 1, 0.016)).toBeLessThan(1);
	});
});
