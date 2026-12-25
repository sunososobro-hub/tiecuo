import getStickVector from "./stickVector";

test('a resting thumb does not move the person', () => {
	expect(getStickVector(0, 0, 60)).toEqual([0, 0]);
	expect(getStickVector(4, -4, 60)).toEqual([0, 0]);
});

test('the speed grows from zero past the dead zone, without a jump', () => {
	expect(getStickVector(0, 6.1, 60)[1]).toBeLessThan(0.01);
});

test('the move is never longer than 1', () => {
	const [x, y] = getStickVector(200, -200, 60);

	expect(Math.hypot(x, y)).toBeCloseTo(1);
	expect(y).toBeLessThan(0);
});
