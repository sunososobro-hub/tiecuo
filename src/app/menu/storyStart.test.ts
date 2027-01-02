import {getDoorstep} from "../../lib/game/story/house";
import {SaveKey} from "../../lib/game/save";
import {getDaySeconds} from "../../lib/game/story/progress";
import {getSurvival} from "../../lib/game/story/survival";
import MathUtils from "../../lib/math/MathUtils";

const {home} = getSurvival().outbreak;
const names = ['location', 'localStorage'] as const;

/** The page opened at this address, by a browser that keeps these */
function open(search: string, kept: Map<string, string> = new Map()): any {
	const globals = {
		location: {search, hash: '', pathname: '/'},
		localStorage: {
			getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value),
			removeItem: (key: string) => kept.delete(key)
		}
	};
	Object.assign(globalThis, globals);
	let page: any;

	jest.isolateModules(() => {
		const {default: menu, getWaitingPlace} = require('./menuState');
		const {getGameStorage} = require('../debug');
		const {Tuning, nobodyAlive} = require('../../lib/game/tuning');
		const {DAY} = require('../../street/story');

		page = {menu, waiting: getWaitingPlace(menu.open, menu.mode), storage: getGameStorage(), day: DAY, start: Tuning.start, nobodyAlive: nobodyAlive()};
	});

	return page;
}

afterEach(() => names.forEach(name => delete (globalThis as any)[name]));

const game = (x: number, z: number): string => JSON.stringify({
	version: 1, survivor: {food: 1, meals: 2, water: 0, money: 0, lived: 0}, stash: {meals: 0}, home: {x, z}, story: 700, savedAt: 1
});

test('?story=survival goes straight to the door of its home: healthy, no raincoat, everybody alive (#1148)', () => {
	const {menu, waiting, day, start, nobodyAlive} = open('?story=survival');

	expect(menu.open).toBe(false);
	expect(menu.mode).toBe('zombie');
	expect(menu.who.gear).toBeUndefined();
	const doorstep = getDoorstep(home);
	expect(menu.takeStart().place).toEqual(doorstep);
	expect(waiting).toEqual({lat: doorstep.lat, lon: doorstep.lon});
	expect(day).toBe(getDaySeconds(getSurvival()));
	expect(nobodyAlive).toBe(false);
	expect(start.pistol + start.billhook).toBe(0);
});

test('a kept story goes on where it was left, and the kept zombie game is neither read nor written over', () => {
	const {x, y} = MathUtils.degrees2meters(24.7, 120.9);
	const kept = new Map([[SaveKey, game(1, 2)]]);
	const fresh = open('?story=survival', kept);
	expect(fresh.storage.getItem(SaveKey)).toBeNull();
	expect(fresh.menu.takeStart().who).toBeDefined();

	fresh.storage.setItem(SaveKey, game(x, y));
	expect(kept.get(SaveKey)).toBe(game(1, 2));

	const again = open('?story=survival', kept);
	expect(again.menu.takeStart()).toEqual({});
	expect(again.waiting.lat).toBeCloseTo(24.7, 6);
	expect(again.waiting.lon).toBeCloseTo(120.9, 6);
	// and the other way round
	expect(open('', kept).storage.getItem(SaveKey)).toBe(game(1, 2));
});

test('without it, also with ?survival, all is as before: the home page, the day of config.json, a dead island', () => {
	for (const search of ['', '?survival', '?survival=1']) {
		const {menu, day, nobodyAlive, start, storage} = open(search);

		expect([search, menu.open, day, nobodyAlive, start.pistol]).toEqual([search, true, 240, true, 1]);
		storage.setItem('one', '1');
		expect((globalThis as any).localStorage.getItem('one')).toBe('1');
	}
});
