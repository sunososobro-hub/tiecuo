import {BodycamMotion, getEyePitch, getLongLensFov, isZombieView, stepExposure, ViewStyles} from "./bodycamMotion";

describe('bodycam', () => {
	it('is still while one stands, and settles after a shot', () => {
		const motion = new BodycamMotion(ViewStyles.living.motion);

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

	it('keeps the fisheye lens for the zombie only', () => {
		expect(isZombieView('')).toBe(false);
		expect(isZombieView('?fly')).toBe(false);
		expect(isZombieView('?zombie')).toBe(true);
		expect(isZombieView('?as=zombie')).toBe(true);
		expect(isZombieView('?as=human')).toBe(false);
		// #566: nothing is drawn over the picture for a living person, on a phone or anywhere else
		expect(ViewStyles.living.picture).toBeNull();
		expect(ViewStyles.zombie.picture.bend).toBeGreaterThan(0);
	});

	it('does not tilt or sway for a living person, who walks and turns', () => {
		const most = (style: 'living' | 'zombie'): number[] => {
			const motion = new BodycamMotion(ViewStyles[style].motion);
			const seen = [0, 0, 0];

			for (let i = 0; i < 180; i++) {
				motion.update(1 / 60, i * 2.5 / 60, 0, i / 60, false);
				[motion.x, motion.roll, motion.y].forEach((v, k) => seen[k] = Math.max(seen[k], Math.abs(v)));
			}

			return seen;
		};
		const [x, roll, y] = most('living');

		expect(x).toBe(0);
		expect(roll).toBe(0);
		expect(y).toBeGreaterThan(0);
		expect(y).toBeLessThan(0.002);
		most('zombie').forEach(v => expect(v).toBeGreaterThan(0.003));
	});

	it('turns the eyes as far as the picture would have moved', () => {
		// the kick of a shot throws the eyes up
		expect(getEyePitch(-0.01, 40, 1.6)).toBeGreaterThan(0);
		// half the height of the picture is half the view
		expect(getEyePitch(-1 / Math.hypot(1, 1.6), 40, 1.6)).toBeCloseTo(20 * Math.PI / 180, 6);
	});

	it('smears with a turn, sideways and up', () => {
		const turn = (fps: number): BodycamMotion => {
			const motion = new BodycamMotion(ViewStyles.zombie.motion);

			for (let i = 0; i <= fps; i++) {
				motion.update(1 / fps, 0, 0, i / fps, false, -i / fps / 2);
			}

			return motion;
		};

		expect(turn(30).smear).toBeCloseTo(0.014, 3);
		expect(turn(30).smearUp).toBeCloseTo(-0.007, 3);
		// at 120 the shutter cannot stay open longer than the picture lasts
		expect(turn(120).smear).toBeCloseTo(1 / 120, 3);
	});

	it('narrows the view for the long lens', () => {
		expect(getLongLensFov(40, 0)).toBeCloseTo(40, 6);
		expect(getLongLensFov(40, 1)).toBeCloseTo(34.4, 0);
	});
});
