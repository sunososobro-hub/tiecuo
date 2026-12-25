import getWalkSpeed, {BackSpeed, RunSpeed, WalkSpeed, getWalkRate, getKeyTurnSpeed} from "./walkSpeed";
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

describe('Walking rate', () => {
	test('stopping is quicker than setting off', () => {
		expect(getWalkRate(0, 0)).toBeGreaterThan(getWalkRate(1, 0));
		expect(getWalkRate(0, -0.5)).toBe(getWalkRate(1, 0));
	});
});

describe('Turning with the arrow keys', () => {
	test('is quicker on foot: half a turn in under two seconds', () => {
		expect(Math.PI / getKeyTurnSpeed(true)).toBeLessThan(2);
		expect(getKeyTurnSpeed(false)).toBe(0.8);
	});
});
