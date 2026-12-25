import Breath from "./breath";

const Step = 1 / 60;

const getSwing = (breath: Breath, seconds: number, speed: number): number => {
	let max = 0;

	for (let t = 0; t < seconds; t += Step) {
		max = Math.max(max, Math.abs(breath.update(speed * Step, Step, 3, 6)));
	}

	return max;
};

describe('Breath', () => {
	test('is slight at rest', () => {
		const swing = getSwing(new Breath(), 10, 0);

		expect(swing).toBeGreaterThan(0.005);
		expect(swing).toBeLessThan(0.007);
	});

	test('is not felt while walking or running', () => {
		expect(getSwing(new Breath(), 10, 3)).toBeCloseTo(0);
		expect(getSwing(new Breath(), 10, 6)).toBeCloseTo(0);
	});

	test('is hard after a run and calms down', () => {
		const breath = new Breath();
		getSwing(breath, 8, 6);

		expect(getSwing(breath, 2, 0)).toBeGreaterThan(0.018);
		getSwing(breath, 15, 0);
		expect(getSwing(breath, 5, 0)).toBeLessThan(0.007);
	});
});
