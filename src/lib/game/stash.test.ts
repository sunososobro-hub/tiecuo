import {BagSize} from './foraging';
import {createSurvivor} from './hunger';
import {createHealth} from './health';
import {createStash, describeFirstDay, moveAtHome, useHome} from './stash';
import {Tuning} from "./tuning";

test('puts everything down at home, takes it back with empty hands', () => {
	const stash = createStash();
	const survivor = createSurvivor();
	const health = createHealth();

	useHome(stash, survivor, health);
	expect([stash.meals, survivor.meals]).toEqual([Tuning.game.startMeals, 0]);
	expect(moveAtHome(stash, survivor, health)).toBe('take');
	useHome(stash, survivor, health);
	expect([stash.meals, survivor.meals]).toEqual([0, Tuning.game.startMeals]);
});

test('nothing to move, or starved: nothing happens', () => {
	const stash = createStash();
	const survivor = createSurvivor();
	const health = createHealth();
	survivor.meals = 0;
	expect(moveAtHome(stash, survivor, health)).toBeNull();

	survivor.meals = 1;
	survivor.food = 0;
	useHome(stash, survivor, health);
	expect([stash.meals, survivor.meals]).toEqual([0, 1]);
});

test('the first day in one line', () => {
	expect(describeFirstDay({meals: 2, water: 1, medicine: 0}, createSurvivor(), createHealth()))
		.toBe('家裡存了乾糧 2、水 1、藥 0。身上還有乾糧 2、水 0、藥 0，沒花完的錢 $600。');
});

test('no more comes back from home than the bag holds, one of each in turn', () => {
	const stash = {meals: BagSize + 3, water: 4, medicine: 2};
	const survivor = createSurvivor();
	const health = createHealth();
	survivor.meals = 0;
	useHome(stash, survivor, health);
	expect([survivor.meals, survivor.water, health.medicine]).toEqual([2, 2, 2]);
	expect(stash).toEqual({meals: BagSize + 1, water: 2, medicine: 0});
});
