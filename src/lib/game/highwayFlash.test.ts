import * as config from '~/resources/config.json';
import {count, createDriver, createScore, Deed, Driver, flash, FlashDefaults as setting, pickTemper, readFlash, stepDriver} from './highwayFlash';

function run(driver: Driver, seconds: number, isInItsWay = true): Deed[] {
	const deeds: Deed[] = [];

	for (let time = 0; time < seconds; time += 0.1) {
		const deed = stepDriver(driver, 0.1, isInItsWay, setting);

		if (deed) {
			deeds.push(deed);
		}
	}

	return deeds;
}

test('config.json has the numbers, and what makes no sense stays', () => {
	expect(readFlash((config as any).highwayFlash)).toEqual(setting);
	expect(readFlash({reach: -1, hotheads: 2, tail: 'x'})).toEqual(setting);
	expect(readFlash({reach: 80}).reach).toBe(80);
});

test('the temper is by chance alone', () => {
	expect(pickTemper(0, setting)).toBe('hothead');
	expect(pickTemper(0.99, setting)).toBe('yield');
});

test('a flash is seen only in the lane, within reach, and once', () => {
	const driver = createDriver('yield');

	expect(flash(driver, 30, false, setting)).toBe(false);
	expect(flash(driver, setting.reach + 1, true, setting)).toBe(false);
	expect(flash(driver, -5, true, setting)).toBe(false);
	expect(flash(driver, 30, true, setting)).toBe(true);
	expect(flash(driver, 30, true, setting)).toBe(false);
});

test('one who yields blinks and moves over', () => {
	const driver = createDriver('yield');

	flash(driver, 30, true, setting);
	expect(run(driver, 10)).toEqual(['signal', 'moveOver']);
});

test('a hothead brakes and gets behind, and can be let by', () => {
	const driver = createDriver('hothead');

	flash(driver, 30, true, setting);
	expect(run(driver, 3)).toEqual(['brake', 'getBehind']);
	expect(run(driver, 1, false)).toEqual(['passed']);
});

test('a hothead who is not let by pushes by', () => {
	const driver = createDriver('hothead');

	flash(driver, 30, true, setting);
	expect(run(driver, 20)).toEqual(['brake', 'getBehind', 'pushedBy']);
});

test('the row grows with cars that make way, is kept by letting by and ends when pushed', () => {
	const score = createScore();

	count(score, 'moveOver', setting);
	count(score, 'moveOver', setting);
	expect(score).toEqual({points: 225, row: 2});
	count(score, 'passed', setting);
	expect(score).toEqual({points: 275, row: 2});
	count(score, 'pushedBy', setting);
	expect(score.row).toBe(0);
});
