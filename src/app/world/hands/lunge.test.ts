import HandPose from "./handPose";

test('the bite of the dead brings both hands well up into view, a plain punch does not (#895)', () => {
	const heights = (isLunge: boolean): number[] => {
		const pose = new HandPose();
		const still = pose.update(0.016, 0, 0, 1.6).map(arm => arm.matrix.values[13]);
		pose.throwPunch(isLunge);

		return pose.update(0.15, 0, 0, 1.6).map((arm, i) => arm.matrix.values[13] - still[i]);
	};

	heights(true).forEach(rise => expect(rise).toBeGreaterThan(0.1));
	heights(false).forEach(rise => expect(rise).toBeCloseTo(0));
});
