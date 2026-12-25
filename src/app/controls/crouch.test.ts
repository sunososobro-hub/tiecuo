import stepEyeHeight, {CrouchEyeHeight, StandingEyeHeight} from "./crouch";

describe('crouch', () => {
	it('should go down and back up over a moment, not at once', () => {
		let height = stepEyeHeight(StandingEyeHeight, true, 1 / 60);

		expect(height).toBeLessThan(StandingEyeHeight);
		expect(height).toBeGreaterThan(CrouchEyeHeight);

		height = stepEyeHeight(height, true, 1);
		expect(height).toBeCloseTo(CrouchEyeHeight, 3);

		expect(stepEyeHeight(height, false, 1)).toBeCloseTo(StandingEyeHeight, 3);
	});
});
