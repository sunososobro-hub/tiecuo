import HeadBob from "./HeadBob";

const run = (bob: HeadBob, speed: number, frames: number): number[] =>
	Array.from({length: frames}, () => bob.update(speed / 60, 1 / 60, 3.2, 6.5));

test('standing still keeps the eyes level', () => {
	expect(run(new HeadBob(), 0, 60).every(y => y === 0)).toBe(true);
});

test('running bobs higher than walking, both only a few centimeters', () => {
	const walk = Math.max(...run(new HeadBob(), 3.2, 180));
	const fast = Math.max(...run(new HeadBob(), 6.5, 180));

	expect(walk).toBeGreaterThan(0.02);
	expect(fast).toBeGreaterThan(walk);
	expect(fast).toBeLessThanOrEqual(0.07);
});

test('the eyes settle after stopping', () => {
	const bob = new HeadBob();
	run(bob, 3.2, 90);

	expect(Math.abs(run(bob, 0, 60).pop())).toBeLessThan(0.001);
});

test('one footfall for each rise and fall, fewer to the meter when running', () => {
	const count = (speed: number): number => {
		const bob = new HeadBob();

		return Array.from({length: 600}, () => {
			bob.update(speed / 60, 1 / 60, 3.2, 6.5);

			return bob.isFootfall;
		}).filter(Boolean).length;
	};

	// Ten seconds: 32 m in strides of 1.5 m, 65 m in strides of 2.25 m
	expect(count(3.2)).toBe(21);
	expect(count(6.5)).toBe(29);
	expect(count(0)).toBe(0);
});
