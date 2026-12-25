import {BagSize} from './foraging';
import {createSurvivor, StartMeals} from './hunger';
import {createStash, describeFirstDay, moveAtHome, useHome} from './stash';

test('puts everything down at home, takes it back with empty hands', () => {
	const stash = createStash();
	const survivor = createSurvivor();

	useHome(stash, survivor);
	expect([stash.meals, survivor.meals]).toEqual([StartMeals, 0]);
	expect(moveAtHome(stash, survivor)).toBe('take');
	useHome(stash, survivor);
	expect([stash.meals, survivor.meals]).toEqual([0, StartMeals]);
});

test('nothing to move, or starved: nothing happens', () => {
	const stash = createStash();
	const survivor = createSurvivor();
	survivor.meals = 0;
	expect(moveAtHome(stash, survivor)).toBeNull();

	survivor.meals = 1;
	survivor.food = 0;
	useHome(stash, survivor);
	expect([stash.meals, survivor.meals]).toEqual([0, 1]);
});

test('the first day in one line', () => {
	expect(describeFirstDay({meals: 2}, createSurvivor())).toBe('家裡存了 2 份乾糧，身上還有 2 份。');
});

test('no more comes back from home than the bag holds', () => {
	const stash = {meals: BagSize + 3};
	const survivor = createSurvivor();
	survivor.meals = 0;
	useHome(stash, survivor);
	expect([stash.meals, survivor.meals]).toEqual([3, BagSize]);
});
