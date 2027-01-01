import {createDebugStorage, fill, giveArm, heal, isDebugAddress, keepAlive, readDebugStart, skyStart, storyAt, whenIs, writeImmortal} from "./debug";
import {Arms} from "./arms";
import {MaxRounds, Rounds} from "./guns";
import {createHealth, hurt, passWound} from "./health";
import {createSurvivor, isDead, passTime} from "./hunger";
import {Game, SaveKey, writeGame} from "./save";
import {listGames, resume, setAside, Storage} from "./slots";

const Day = 240;

const game = (story: number): string => writeGame({
	survivor: createSurvivor(), stash: {meals: 0, water: 0, medicine: 0},
	arms: {}, homeArms: {}, taken: {}, home: {x: 1, z: 2}, story, savedAt: 1
} as Game);

test('only ?debug opens it', () => {
	expect(['', '?engine=three', '?x=debug'].some(isDebugAddress)).toBe(false);
	expect(['?debug', '?fly&debug&day=2'].every(isDebugAddress)).toBe(true);
});

test('the real games stay the same to the letter, whatever the test game does', () => {
	const items = new Map([[SaveKey, game(100)]]);
	const real: Storage = {
		getItem: key => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
		removeItem: key => void items.delete(key)
	};
	setAside(real);
	real.setItem(SaveKey, game(200));
	const before = [...items];

	const test = createDebugStorage(real);
	expect(listGames(test)).toEqual([]);
	test.setItem(SaveKey, game(300));
	setAside(test);
	test.setItem(SaveKey, game(400));
	resume(test, 0);
	writeImmortal(test, true);
	expect(listGames(test).map(({game}) => game.story)).toEqual([300, 400]);
	expect([...items].filter(([key]) => !key.startsWith('debug.'))).toEqual(before);

	test.removeItem(SaveKey);
	expect(listGames(real).map(({game}) => game.story)).toEqual([200, 100]);
	expect([...items].filter(([key]) => !key.startsWith('debug.'))).toEqual(before);
});

test('days and nights are those of the story', () => {
	for (const day of [1, 2, 3]) {
		expect(whenIs(storyAt(day, false, Day), Day)).toEqual({day, night: false});
	}

	expect(whenIs(storyAt(2, true, Day), Day)).toEqual({day: 2, night: true});
	expect(whenIs(storyAt(3, true, Day), Day)).toEqual({day: 3, night: true});
	// the first day has no night
	expect(storyAt(1, true, Day)).toBe(0);
});

test('a weapon goes into the hands at once, with no more than two carried', () => {
	const arms: Arms = {};
	const rounds: Rounds = {pistol: 3};

	giveArm(arms, rounds, 'knife');
	giveArm(arms, rounds, 'pistol');
	giveArm(arms, rounds, 'rifle');
	expect(Object.entries(arms).filter(([, count]) => count)).toEqual([['pistol', 1], ['rifle', 1]]);
	expect(rounds).toEqual({pistol: MaxRounds.pistol, rifle: MaxRounds.rifle});

	rounds.pistol = 0;
	giveArm(arms, rounds, 'pistol');
	expect(arms.pistol).toBe(1);
	expect(rounds.pistol).toBe(MaxRounds.pistol);
});

test('nobody dies while told not to, and everybody gets well', () => {
	const survivor = createSurvivor();
	const health = createHealth();
	hurt(health, 'bite', Day);

	for (let i = 0; i < 10 * Day; i++) {
		keepAlive(survivor, health, 1);
		passTime(survivor, 1, Day);
		passWound(health, survivor, 1);
	}

	expect(isDead(survivor)).toBe(false);
	passWound(health, survivor, 10);
	expect(isDead(survivor)).toBe(true);
	heal(health);
	fill(survivor);
	expect(survivor.food).toBe(1);
	expect(survivor.cause).toBeUndefined();
	expect(health.wound).toBe('none');
});

test('the address says when, with what and with how many of the dead', () => {
	expect(readDebugStart('?debug')).toEqual({day: 2, night: false, arm: null, dead: 0, clock: null, ride: null});
	expect(readDebugStart('?debug&day=3&night&arm=pistol&dead=5')).toEqual({day: 3, night: true, arm: 'pistol', dead: 5, clock: null, ride: null});
	expect(readDebugStart('?debug&day=9&night=0&arm=tank&dead=-1')).toEqual({day: 2, night: false, arm: null, dead: 0, clock: null, ride: null});
	expect(readDebugStart('?debug&dead=9999').dead).toBe(20);
	expect(readDebugStart('?debug&day=1&ride=moto').ride).toBe('moto');
	expect(readDebugStart('?debug&ride=tank').ride).toBeNull();
});

test('the sky follows the clock, and stands still in the test game', () => {
	expect(skyStart('', 5)).toEqual({mode: 0, time: 5, multiplier: 1});
	expect(skyStart('?debug&day=1', 5)).toEqual({mode: 1, time: 5, multiplier: 0});

	const night = skyStart('?debug&day=1&night', 5);

	expect(night).toEqual(skyStart('?debug&night', 9));
	expect(night.mode).toBe(0);
	expect(night.multiplier).toBe(0);
});
