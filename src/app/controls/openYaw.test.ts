import getOpenYaw from "~/app/controls/openYaw";

describe('getOpenYaw', () => {
	it('keeps the view when the way ahead is open', () => {
		expect(getOpenYaw(1, () => false)).toBe(1);
	});

	it('turns away from a wall ahead by no more than needed', () => {
		// A wall across x = 0.5, the person looks at it
		const yaw = getOpenYaw(0, dx => dx >= 0.5);

		expect(Math.cos(yaw) * 4).toBeLessThan(0.5);
		expect(Math.abs(yaw)).toBeCloseTo(Math.PI / 2);
	});

	it('takes the only way out of a narrow dead end', () => {
		// Walls 0.5 m on both sides and ahead: only backwards is open
		const yaw = getOpenYaw(0, (dx, dz) => dx >= 0.5 || Math.abs(dz) >= 0.5);

		expect(Math.cos(yaw)).toBeCloseTo(-1);
	});
});
