import stepFloorLift from "~/app/controls/floorLift";

test('goes up a step over several frames, not in one', () => {
	let lift = stepFloorLift(0, 100, 100.6, 1 / 60);
	expect(lift).toBeGreaterThan(0);
	expect(lift).toBeLessThan(0.2);

	for (let i = 0; i < 60; i++) {
		lift = stepFloorLift(lift, 100, 100.6, 1 / 60);
	}

	expect(lift).toBeCloseTo(0.6, 3);
});

test('comes down the same way, and never sinks under the ground', () => {
	expect(stepFloorLift(0.6, 100, null, 1 / 60)).toBeGreaterThan(0.4);
	expect(stepFloorLift(0, 100, 99, 1 / 60)).toBe(0);
});
