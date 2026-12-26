import {isNight} from "./night";

it('is dark at the start of every day after the first', () => {
	expect(isNight(10, 100)).toBe(false);
	expect(isNight(110, 100)).toBe(true);
	expect(isNight(150, 100)).toBe(false);
	expect(isNight(1020, 100)).toBe(true);
});
