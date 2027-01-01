import {createHealth} from "../health";
import {createSurvivor, Survivor} from "../hunger";
import type {Health} from "../health";
import {BagSize} from "../foraging";
import {MaxMedicine} from "../health";
import {countTrunk, createTrunk, findTrunkMistakes, putIn, readCars, sumTrunks, takeOut} from "./trunk";

const bag = (meals: number, water: number, medicine: number): [Survivor, Health] => [{...createSurvivor(), meals, water}, {...createHealth(), medicine}];
const sum = (survivor: Survivor, health: Health): number => survivor.meals + survivor.water + health.medicine;

test('whatever one puts in and takes out, nothing comes out of nowhere and nothing is lost', () => {
	const [survivor, health] = bag(0, 0, 0);
	const trunk = createTrunk();
	let all = 0;
	let draw = 7;
	const random = (n: number): number => (draw = draw * 16807 % 2147483647) % n;

	for (let i = 0; i < 2000; i++) {
		if (random(3) === 0 && sum(survivor, health) < BagSize) {
			const kind = random(3);
			all++;

			if (kind === 2 && health.medicine < MaxMedicine) {
				health.medicine++;
			} else {
				survivor[kind ? 'water' : 'meals']++;
			}
		}

		const before = [sum(survivor, health), countTrunk(trunk)];
		const moved = random(2) ? putIn(trunk, survivor, health, {size: 9}) : -takeOut(trunk, survivor, health);
		expect([sum(survivor, health), countTrunk(trunk)]).toEqual([before[0] - moved, before[1] + moved]);
		expect(sum(survivor, health) + countTrunk(trunk)).toBe(all);
		expect(countTrunk(trunk)).toBeLessThanOrEqual(9);
		expect(sum(survivor, health)).toBeLessThanOrEqual(BagSize);
		expect(health.medicine).toBeLessThanOrEqual(MaxMedicine);

		// somebody eats all of it now and then
		if (i % 200 === 199) {
			all -= sum(survivor, health);
			Object.assign(survivor, {meals: 0, water: 0});
			health.medicine = 0;
		}
	}
});

test('when there is not room for all of it, one of each goes in by turns', () => {
	const [survivor, health] = bag(4, 2, 0);
	const trunk = createTrunk();

	expect(putIn(trunk, survivor, health, {size: 3})).toBe(3);
	expect(trunk).toEqual({meals: 2, water: 1, medicine: 0});
	expect([survivor.meals, survivor.water]).toEqual([2, 1]);
	expect(putIn(trunk, survivor, health, {size: 3})).toBe(0);
});

test('the dead put nothing in and take nothing out', () => {
	const [survivor, health] = bag(2, 0, 0);
	const trunk = {...createTrunk(), water: 2};
	survivor.food = 0;
	expect([putIn(trunk, survivor, health, {size: 9}), takeOut(trunk, survivor, health)]).toEqual([0, 0]);
});

test('the cars of a kept game come back where they were, and nonsense does not', () => {
	const vehicle = {type: 'car' as const, kind: 2, paint: 1, rider: 5, length: 4.4};
	const own = {vehicle, x: 100, z: 200, heading: 1, tank: 0.4, trunk: {meals: 3, water: 2, medicine: 1}, isOwn: true};
	const other = {...own, x: 300, isOwn: undefined as boolean, isUp: true};
	const read = readCars(JSON.parse(JSON.stringify([own, other])));

	expect(read).toEqual([own, {vehicle, x: 300, z: 200, heading: 1, tank: 0.4, trunk: own.trunk, isUp: true}]);
	// one car is the player's, not two
	expect(readCars([own, {...own, x: 5}]).map(({x}) => x)).toEqual([100]);
	expect(readCars([null, {...own, x: NaN}, {...own, vehicle: {type: 'tank'}}, 4])).toEqual([]);
	expect(readCars('nonsense')).toEqual([]);
	expect(readCars([{...own, trunk: {meals: -3, water: 'a'}, tank: 7}])[0]).toMatchObject({trunk: createTrunk(), tank: 1});
	expect(sumTrunks(read.map(({trunk}) => trunk))).toEqual({meals: 6, water: 4, medicine: 2});
});

test('a mistake in the size is found', () => {
	expect(findTrunkMistakes({size: 24})).toEqual([]);
	expect(findTrunkMistakes({size: 2.5})).toHaveLength(1);
	expect(findTrunkMistakes({size: 24, sise: 3})[0]).toContain('sise');
	expect(findTrunkMistakes(undefined)).toHaveLength(1);
});
