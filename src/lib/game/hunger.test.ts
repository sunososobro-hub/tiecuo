import {createSurvivor, describeSurvivor, eat, isDead, passTime} from "./hunger";
import {Tuning} from "./tuning";

const day = 100;

test('one starves without food, and time stops counting then', () => {
	const survivor = createSurvivor();
	passTime(survivor, 1000, day);

	expect(isDead(survivor)).toBe(true);
	expect(survivor.lived).toBeCloseTo(150);
	expect(eat(survivor)).toBe(false);
	expect(describeSurvivor(survivor, day)).toBe('你餓死了。活到第 2 天。');
});

test('eating fills up, until nothing is left to eat', () => {
	const survivor = createSurvivor();
	passTime(survivor, 120, day);

	for (let i = 0; i < Tuning.game.startMeals; i++) {
		expect(eat(survivor)).toBe(true);
	}

	expect(survivor.food).toBe(1);
	expect(eat(survivor)).toBe(false);
});

test('with hunger off the days go by and one stays full (#380)', () => {
	const survivor = createSurvivor();
	survivor.food = 0.1;
	passTime(survivor, 1000, 100, false);
	expect(survivor.food).toBe(1);
	expect(survivor.lived).toBe(1000);
});
