import {countdownText, isCareful} from "./trialArea";

test('every other look is a careful neighbour', () => {
	expect([0, 1, 2, 3].filter(isCareful)).toEqual([1, 3]);
});

test('the countdown runs until dark and then goes away', () => {
	expect(countdownText(240)).toBe('天黑前囤貨　還有 4:00');
	expect(countdownText(60.2)).toBe('天黑前囤貨　還有 1:01');
	expect(countdownText(0.4)).toBe('天黑前囤貨　還有 0:01');
	expect(countdownText(0)).toBeNull();
	expect(countdownText(-5)).toBeNull();
});
