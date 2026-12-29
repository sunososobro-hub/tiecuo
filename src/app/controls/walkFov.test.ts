import getWalkFov, {FightPushFov, getRunFov, stepFightFov} from "./walkFov";

describe('Field of view on the street', () => {
	test('a wide screen keeps the setting', () => {
		expect(getWalkFov(40, 16 / 9)).toBe(40);
	});

	test('an upright phone sees more, up to a limit', () => {
		expect(getWalkFov(40, 390 / 844)).toBe(75);
		expect(getWalkFov(40, 3 / 4)).toBeCloseTo(57.8, 1);
	});

	test('a wider setting is not narrowed', () => {
		expect(getWalkFov(90, 390 / 844)).toBe(90);
	});
});

test('the view widens only when really running', () => {
	expect(getRunFov(0, 3.2, 6.5)).toBe(0);
	expect(getRunFov(3.2, 3.2, 6.5)).toBe(0);
	expect(getRunFov(6.5, 3.2, 6.5)).toBe(6);
	expect(getRunFov(20, 3.2, 6.5)).toBe(6);
});

test('a swing pushes the view in a little, then lets go', () => {
	expect(FightPushFov).toBeLessThan(0);
	expect(stepFightFov(FightPushFov, 0)).toBe(FightPushFov);
	expect(stepFightFov(FightPushFov, 0.1)).toBeGreaterThan(FightPushFov);
	expect(stepFightFov(FightPushFov, 1)).toBe(0);
	expect(stepFightFov(0, 1)).toBe(0);
});
