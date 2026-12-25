import getWalkSpeed, {BackSpeed, RunSpeed, WalkSpeed} from "./walkSpeed";
import {CrouchSpeed} from "./crouch";

describe('Walking speed', () => {
	test('ahead and sideways can be run', () => {
		expect(getWalkSpeed(1, 0, false, false)).toBe(WalkSpeed);
		expect(getWalkSpeed(1, 0, true, false)).toBe(RunSpeed);
		expect(getWalkSpeed(0, -1, true, false)).toBe(RunSpeed);
		expect(getWalkSpeed(-0.3, 0.9, true, false)).toBe(RunSpeed);
	});

	test('backwards is slow, with no running', () => {
		expect(getWalkSpeed(-1, 0, false, false)).toBe(BackSpeed);
		expect(getWalkSpeed(-1, 0, true, false)).toBe(BackSpeed);
		expect(getWalkSpeed(-0.9, 0.3, true, false)).toBe(BackSpeed);
	});

	test('crouching is slower still', () => {
		expect(getWalkSpeed(-1, 0, true, true)).toBe(CrouchSpeed);
	});
});
