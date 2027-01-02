import type ControlsSystemType from "~/app/systems/ControlsSystem";
import type {GameMode} from "~/lib/game/mode";
import {beginsInOwnEyes} from "~/lib/game/mode";

jest.mock('~/resources/config.json', () => {
	const config = jest.requireActual('../../resources/config.json');

	// some take all of it and some its default
	return {...config, __esModule: true, default: config};
});

// Through whose eyes a game begins (#1403): the address is read, the menu and the walking are the real ones, on level ground without a map
jest.mock('~/app/systems/SceneSystem', () => ({__esModule: true, default: class Scene {}}));
jest.mock('~/app/systems/TerrainSystem', () => ({__esModule: true, default: class Terrain {}}));
jest.mock('~/app/systems/TileSystem', () => ({__esModule: true, default: class Tiles {}}));
jest.mock('~/app/systems/CursorStyleSystem', () => ({__esModule: true, default: class Cursor {}}));
jest.mock('~/app/controls/WalkSounds', () => ({__esModule: true, default: class Sounds {
	public update(): void {
		// nothing is heard here
	}
}}));
jest.mock('~/app/world/story/ActionDock', () => ({__esModule: true, default: (): unknown => ({show: jest.fn()})}));
jest.mock('~/app/controls/stickRing', () => ({__esModule: true, default: class Ring {
	public update(): void {
		// no thumb
	}
}}));

const Globals = ['window', 'document', 'location', 'sessionStorage', 'localStorage', 'HTMLInputElement', 'HTMLTextAreaElement', 'getComputedStyle'];
const before = new Map(Globals.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));

afterEach(() => before.forEach((was, name) => {
	if (was) {
		Object.defineProperty(globalThis, name, was);
	} else {
		delete (globalThis as Record<string, unknown>)[name];
	}
}));

interface Game {
	controls: ControlsSystemType;
	press: (code: string) => void;
	run: (seconds: number) => void;
}

/** A fresh load of this address. `again`: what the last page left for this one */
function open(search: string, hash: string = '', again: GameMode = null): Game {
	const listeners: [string, (e: unknown) => void][] = [];
	const listen = (type: string, listener: (e: unknown) => void): unknown => listeners.push([type, listener]);
	const classes = {add: jest.fn(), remove: jest.fn(), toggle: jest.fn(), contains: () => false};
	const element: unknown = new Proxy({
		addEventListener: listen, classList: classes, dataset: {}, clientWidth: 800, clientHeight: 400, getContext: (): null => null,
		getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 400}),
		style: {setProperty: jest.fn()}, attributes: {getNamedItem: (): null => null}
	} as Record<string, unknown>, {
		get: (own, key: string): unknown => key in own ? own[key] : /^(append|remove|set|query|create)/.test(String(key)) ? (): unknown => element : undefined
	});
	const kept = new Map(again ? [['tiecuo-again', again as string]] : []);
	const storage = {
		getItem: (key: string): string => kept.get(key) ?? null, setItem: (key: string, value: string): void => void kept.set(key, value), removeItem: (key: string): void => void kept.delete(key)
	};
	const location = {pathname: '/', search, hash, href: `http://localhost/${search}${hash}`, hostname: 'localhost'};
	const window = {
		location, addEventListener: listen, matchMedia: () => ({matches: false, addEventListener: jest.fn()}), innerWidth: 800, innerHeight: 400,
		history: {replaceState: jest.fn()}, localStorage: storage, sessionStorage: storage
	};

	class Input {}
	Object.entries({
		window, location, sessionStorage: storage, localStorage: storage, HTMLInputElement: Input, HTMLTextAreaElement: Input,
		document: {addEventListener: listen, getElementById: () => element, createElement: () => element, querySelector: () => element, body: element, activeElement: element, pointerLockElement: null, documentElement: element}
	}).forEach(([name, value]) => Object.defineProperty(globalThis, name, {value, configurable: true, writable: true}));

	let controls: ControlsSystemType = null;

	jest.isolateModules(() => {
		const load = (file: string): any => require(file).default;
		const Camera = load('~/lib/core/PerspectiveCamera');
		const camera = new Camera({fov: 40, near: 10, far: 1000, aspect: 2});
		const heights = {getHeightGlobalInterpolated: () => 5};
		const systems = new Map<unknown, unknown>([
			[load('~/app/systems/SceneSystem'), {objects: {camera}}],
			[load('~/app/systems/TerrainSystem'), {terrainHeightProvider: heights}],
			[load('~/app/systems/TileSystem'), {tiles: new Map()}],
			[load('~/app/systems/CursorStyleSystem'), {}]
		]);

		controls = new (load('~/app/systems/ControlsSystem'))();
		(controls as any).systemManager = {getSystem: (system: unknown) => systems.get(system)};
	});

	const run = (seconds: number): void => {
		for (let t = 0; t < seconds; t += 0.05) {
			controls.update(0.05);
		}
	};

	return {controls, run, press: code => listeners.forEach(([type, listener]) => type === 'keydown' && listener({code, repeat: false, preventDefault: jest.fn()}))};
}

/** As far as standing in the street. There is no map, so that is when the waiting for it is over */
function enter(...address: Parameters<typeof open>): Game {
	const game = open(...address);

	for (let i = 0; i < 400 && game.controls.walkState !== 'walking'; i++) {
		game.controls.update(0.5);
	}

	expect(game.controls.walkState).toBe('walking');
	return game;
}

const Place = '#22.65498,121.47393,5.00,15.00,20.00';

// 「浮潛」 of the home page goes to the address in the first line, and loading again asks for the same address once more
describe.each([
	['the home page, and loading again', '?nostats=1&mode=relax', ''],
	['the old address', '?mode=dive', ''],
	['a link with a place', '?mode=relax', Place],
	['the old address with a place', '?mode=dive', Place]
])('the scenery by %s', (_name, search, hash) => {
	it('begins through one\'s own eyes, level, and stays so', () => {
		const {controls, run} = enter(search, hash);

		expect([controls.isThirdPerson, controls.isFirstPerson, controls.body]).toEqual([false, true, null]);
		expect(controls.walkPitch).toBeCloseTo(0);
		run(2);
		expect([controls.isFirstPerson, controls.cameraDistance]).toEqual([true, 0]);
		expect(controls.walkPitch).toBeCloseTo(0);
	});

	it('steps back behind the shoulder with V, and into the eyes again', () => {
		const {controls, run, press} = enter(search, hash);

		press('KeyV');
		run(1);
		expect(controls.isThirdPerson).toBe(true);
		expect(controls.cameraDistance).toBeGreaterThan(1);
		press('KeyV');
		run(1);
		expect([controls.isFirstPerson, controls.cameraDistance]).toEqual([true, 0]);
		expect(controls.walkPitch).toBeCloseTo(0);
	});
});

it('goes into the sea and out again through one\'s own eyes, without the look being turned', () => {
	const {controls, run, press} = enter('?mode=relax');
	let eye: number = null;
	(controls as any).freeNavigator.swimmer = {pace: 1, update: (): number => eye, step: (): null => null};
	const look = (): unknown[] => [controls.isFirstPerson, controls.cameraDistance, Math.abs(controls.walkPitch) < 1e-6];

	for (eye of [0.6, -2, 0.6, null, 0.6, null]) {
		run(0.05);
		expect(look()).toEqual([true, 0, true]);
		run(1);
		expect(look()).toEqual([true, 0, true]);
	}

	// who stepped back on the shore is behind the shoulder there again
	press('KeyV');
	run(1);
	eye = -2;
	run(1);
	expect(look()).toEqual([true, 0, true]);
	eye = null;
	run(1);
	expect(controls.isThirdPerson).toBe(true);
});

it('keeps the others behind the shoulder: the first of the dead, the driving, and a link without a mode', () => {
	for (const address of [['', '', 'infect'], ['', '', 'race'], ['', Place]] as Parameters<typeof open>[]) {
		expect(enter(...address).controls.isThirdPerson).toBe(true);
	}
});

it('is level from the first frame, also where the ground is there at once', () => {
	const {controls} = open('?mode=relax');

	// what is behind the home page is loaded long before the game begins: standing and the first picture are one frame
	controls.update(100);
	controls.update(0.05);
	expect(controls.walkState).toBe('walking');
	expect(controls.walkPitch).toBeCloseTo(0);
});

it('says for every mode how it begins', () => {
	const modes: GameMode[] = ['zombie', 'infect', 'race', 'relax', 'guess'];

	expect(modes.map(mode => beginsInOwnEyes(mode, false))).toEqual([true, false, false, true, true]);
	expect(modes.map(mode => beginsInOwnEyes(mode, true))).toEqual([false, false, false, true, true]);
});
