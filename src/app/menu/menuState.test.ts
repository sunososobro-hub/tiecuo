import Menu from './menuState';
import {hasDead, showsSurvival, StartPlaces} from '../../lib/game/mode';

test('back to the home page stands the game still, going on takes it up again (#560)', () => {
	Menu.close({});
	expect(Menu.paused).toBe(false);

	Menu.reopen();
	expect(Menu.open).toBe(true);
	expect(Menu.paused).toBe(true);
	expect(Menu.takeStart()).toEqual({});

	Menu.back();
	expect(Menu.paused).toBe(false);
	expect(Menu.takeStart()).toBeNull();
});

test('the first of the dead begins where the zombie game does, wherever that is moved to (#728)', () => {
	expect(StartPlaces.infect).toBe(StartPlaces.zombie);
	expect(hasDead('infect')).toBe(false);
});

test('chosen in the middle of another game it begins after a fresh load (#728)', () => {
	const kept = new Map([['tiecuo-again', 'infect']]);
	Object.assign(globalThis, {sessionStorage: {getItem: (key: string) => kept.get(key) ?? null, removeItem: (key: string) => kept.delete(key)}});
	jest.isolateModules(() => {
		const {default: again} = require('./menuState');

		expect(again.mode).toBe('infect');
		expect(again.open).toBe(false);
		expect(again.takeStart().place).toEqual(StartPlaces.zombie);
	});
	expect(kept.size).toBe(0);
	delete (globalThis as {sessionStorage?: unknown}).sessionStorage;
});

test('the survival game is hidden unless the address asks for it (#775)', () => {
	expect(showsSurvival('')).toBe(false);
	expect(showsSurvival('?engine=old')).toBe(false);
	expect(showsSurvival('?survival')).toBe(true);
	expect(showsSurvival('?menu=1&survival=1')).toBe(true);
});

test('the home page is asked for after a reload, also with a place in the address (#756)', () => {
	const kept = new Map<string, string>();
	Object.assign(globalThis, {sessionStorage: {
		getItem: (key: string): string => kept.get(key) ?? null,
		setItem: (key: string, value: string): void => void kept.set(key, value),
		removeItem: (key: string): void => void kept.delete(key)
	}});

	jest.isolateModules(() => {
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const fresh = require('./menuState');
		fresh.playHomeNext();
	});
	jest.isolateModules(() => {
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const {default: menu} = require('./menuState');
		expect(menu.open).toBe(true);
		expect(menu.started).toBe(false);
	});

	expect(kept.size).toBe(0);
	delete (globalThis as {sessionStorage?: unknown}).sessionStorage;
});
