import Menu from './menuState';
import {applyScenery, applySurvival, hasDead, listenSceneryTag, listenSurvival, StartPlaces, survivalEntry} from '../../lib/game/mode';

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

test('"survival" of config.json: three values, anything else is hidden (#792)', () => {
	const heard: string[] = [];
	const stop = listenSurvival(value => heard.push(value));

	for (const raw of ['trial', 'full', 'hidden', 'trial', 'on', 1, undefined]) {
		applySurvival(raw);
	}

	stop();
	applySurvival('full');
	// the first is what is known before config.json has come
	expect(heard).toEqual(['hidden', 'trial', 'full', 'hidden', 'trial', 'hidden', 'hidden', 'hidden']);
	applySurvival();
});

test('?survival brings the survival game in full whatever is set (#775)', () => {
	expect(survivalEntry('')).toBe('hidden');
	expect(survivalEntry('?engine=old', 'trial')).toBe('trial');
	expect(survivalEntry('?survival')).toBe('full');
	expect(survivalEntry('?menu=1&survival=1', 'hidden')).toBe('full');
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

test('"scenery.tag" of config.json: the words under 「風景」, nothing without (#1031)', () => {
	const heard: string[] = [];
	const stop = listenSceneryTag(tag => heard.push(tag));

	for (const raw of [{tag: '實驗中'}, {tag: ''}, {tag: 3}, null, undefined]) {
		applyScenery(raw);
	}

	stop();
	expect(heard).toEqual(['', '實驗中', '', '', '', '']);
});

test('the island by its address, and gone from it when another game is asked for (#1031)', () => {
	const gone: string[] = [];
	const kept = new Map<string, string>();
	const at = {pathname: '/', search: '?nostats=1', hash: '', assign: (to: string): void => void gone.push(to), reload: (): void => void gone.push('again')};
	Object.assign(globalThis, {location: at, sessionStorage: {
		getItem: (key: string): string => kept.get(key) ?? null,
		setItem: (key: string, value: string): void => void kept.set(key, value),
		removeItem: (key: string): void => void kept.delete(key)
	}});

	const load = (): {menu: typeof Menu; pages: typeof import('./menuState'); island: boolean} => {
		let result: ReturnType<typeof load> = null;
		jest.isolateModules(() => {
			const pages = require('./menuState');
			result = {menu: pages.default, pages, island: require('../../lib/scenery/island').isIslandShown()};
		});
		return result;
	};

	const home = load();
	expect([home.menu.open, home.island]).toEqual([true, false]);
	home.pages.reloadOffIsland();
	home.pages.goToIsland();
	expect(gone).toEqual(['again', '/?nostats=1&mode=relax']);

	at.search = '?nostats=1&mode=relax';
	const there = load();
	expect([there.menu.open, there.menu.mode, there.island]).toEqual([false, 'relax', true]);
	there.pages.playInfectNext();
	there.pages.reloadOffIsland();
	expect(gone[2]).toBe('/?nostats=1');

	at.search = '?nostats=1';
	const dead = load();
	expect([dead.menu.open, dead.menu.mode, dead.island]).toEqual([false, 'infect', false]);

	delete (globalThis as {location?: unknown}).location;
	delete (globalThis as {sessionStorage?: unknown}).sessionStorage;
});
