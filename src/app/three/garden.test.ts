import {readFileSync} from "fs";
import {createDive, createShore, getWaterDistance, isTooSmall} from "./garden";
import createDoor from "./gardenDoor";
import createGardenRecord from "./gardenRecord";
import {SnorkelConfig} from "~/lib/scenery/snorkel";

jest.mock("~/app/systems/ControlsSystem", () => ({}));

const settle = (): Promise<void> => new Promise(done => setImmediate(done));

describe('into the garden under water (#1118)', () => {
	it('goes in once for each time the eyes go under', async () => {
		const enter = jest.fn(async () => undefined);
		const dive = createDive(enter);

		dive(false, true);
		dive(true, true);
		dive(true, true);
		await settle();
		// still under when back
		dive(true, true);
		expect(enter).toHaveBeenCalledTimes(1);
		dive(false, true);
		dive(true, true);
		await settle();
		expect(enter).toHaveBeenCalledTimes(2);
	});

	it('leaves one in the water of the reef until the garden is ready, and then takes one there in the middle of the dive', async () => {
		const enter = jest.fn(async () => undefined);
		const dive = createDive(enter);

		dive(true, false);
		dive(true, false);
		expect(enter).not.toHaveBeenCalled();
		dive(true, true);
		expect(enter).toHaveBeenCalledTimes(1);
		await settle();
	});

	it('is made ready on the way down to the water, not where the island is entered nor inland, and let go of far away', () => {
		const shore = createShore(40, 120);

		// on the quay, 12 m from the water, and off inland
		expect([12, 12, 11, 20, 39].map(shore)).toEqual([null, null, null, null, null]);
		expect(shore(90)).toBeNull();
		expect(shore(121)).toBe('release');
		expect(shore(Infinity)).toBe('release');
		expect(shore(80)).toBeNull();
		expect(shore(38)).toBe('prepare');

		// from the quay straight to the water
		const direct = createShore(40, 120);

		expect([12, 11, 10].map(direct)).toEqual([null, null, 'prepare']);
		// put there by the game
		expect(createShore(40, 120)(0)).toBe('prepare');
		expect(SnorkelConfig.garden.near).toBeLessThan(SnorkelConfig.garden.far);
	});

	it('finds the nearest deep water', () => {
		const isDeep = (x: number): boolean => x > 30;

		expect(getWaterDistance(40, 0, 120, isDeep)).toBe(0);
		expect(getWaterDistance(20, 5, 120, isDeep)).toBeCloseTo(11);
		expect(getWaterDistance(-30, 5, 120, isDeep)).toBeGreaterThan(59);
		expect(getWaterDistance(-30, 5, 120, isDeep)).toBeLessThan(68);
		expect(getWaterDistance(-100, 5, 120, isDeep)).toBe(Infinity);
	});
});

describe('the page of the garden', () => {
	const page: string = jest.requireActual('../../../abyssal-garden/bridge/page.js')();
	const main = readFileSync('abyssal-garden/source/src/main.js', 'utf8');

	it('has the author\'s program, his license and what was changed, and the bridge after it', () => {
		expect(page).toContain('Copyright (c) 2026 Maksymilian Dendura');
		expect(page).toContain('Permission is hereby granted');
		expect(page).toContain('Changed for this game');

		// main.js is the only one changed on the way (main.js.patch.js)
		for (const file of ['quality', 'math', 'shaders', 'world', 'audio']) {
			expect(page).toContain(readFileSync(`abyssal-garden/source/src/${file}.js`, 'utf8'));
		}

		expect(page.indexOf('window.closeGarden')).toBeLessThan(page.indexOf('const canvas = $('));
		expect(page.indexOf('window.enterGarden')).toBeGreaterThan(page.indexOf('function mkSound'));
		// comes in deeper than where one goes out again
		expect(SnorkelConfig.garden.enter).toHaveLength(6);
		expect(SnorkelConfig.garden.enter[1]).toBeLessThan(-3);
	});

	it('is a program, and so is its worker', () => {
		const script = /<script>([^]*)<\/script>/.exec(page)[1];
		const grow: string = JSON.parse(/^.*const GROW = (".*");$/m.exec(script)[1]);

		expect(() => new Function(script)).not.toThrow();
		expect(() => new Function(`const LV = 0, THIN = 1; let onmessage;${grow}`)).not.toThrow();
		expect(grow).not.toMatch(/\/\*(ROCK|NEAR|MESHES)\*\//);
	});

	it('hides the author\'s title and menu behind the game without waiting for his fading', () => {
		expect(page).toMatch(/\[data-behind\] #m \{ visibility: hidden !important; opacity: 0 !important; \}/);
		expect(page.indexOf('setBehind(!!window.frameElement')).toBeLessThan(page.indexOf('const canvas = $('));
		expect(page.indexOf('setBehind(false)')).toBeGreaterThan(page.indexOf('window.enterGarden'));
		expect(page.indexOf('setBehind(true)')).toBeGreaterThan(page.indexOf('window.parkGarden'));
	});

	it('leaves nothing on the thread of the game that takes seconds', () => {
		const {text} = jest.requireActual('../../../abyssal-garden/bridge/main.js.patch.js')(main);

		for (const slow of ['makeWorld(', 'buildTerrain(', 'meshShip()', ' device.createRenderPipeline(', 'device.createComputePipeline(', 'const size = NX * NY * NZ']) {
			expect(main).toContain(slow);
			expect(text).not.toContain(slow);
		}
	});

	it('does not build from a main.js it does not know', () => {
		const patch = jest.requireActual('../../../abyssal-garden/bridge/main.js.patch.js');

		expect(() => patch(main.replace('const Wd = makeWorld(', 'const Wd = growWorld('))).toThrow('main.js has changed');
	});
});

describe('the door of the garden', () => {
	const steps: string[] = [];
	const listeners = new Set<(e: unknown) => void>();
	let frame: any = null;
	const made: any[] = [];
	const inside = {
		focus: (): number => steps.push('focus'), enterGarden: (): number => steps.push('enter'),
		parkGarden: (): number => steps.push('park'), closeGarden: (): number => steps.push('close')
	};
	const say = (garden: string, source: unknown = inside): void => [...listeners].forEach(f => f({source, origin: 'here', data: {garden}}));
	const game = {pause: (is: boolean): number => steps.push(is ? 'pause' : 'go on'), comeUp: (): number => steps.push('up')};
	const {garden} = SnorkelConfig;
	const {seconds} = garden;
	const Whole = ['pause', 'enter', 'focus', 'park', 'up', 'go on'];

	beforeEach(() => {
		steps.length = 0;
		listeners.clear();
		made.length = 0;
		frame = null;
		Object.assign(global, {
			location: {origin: 'here'},
			window: {
				setTimeout, addEventListener: (_: string, f: () => void) => listeners.add(f),
				removeEventListener: (_: string, f: () => void) => listeners.delete(f), focus: (): void => undefined
			},
			document: {
				body: {append: (): void => undefined},
				createElement: (tag: string): unknown => {
					const element = {style: {}, dataset: {}, remove: (): number => tag === 'iframe' ? steps.push('gone') : 0,
						contentWindow: inside, contentDocument: {getElementById: (): unknown => ({})}};

					made.push(element);
					frame = tag === 'iframe' ? element : frame;
					return element;
				}
			}
		});
		jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});
	afterEach(() => {
		garden.seconds = seconds;
		jest.restoreAllMocks();
		['location', 'window', 'document'].forEach(name => delete (global as any)[name]);
	});

	it('goes in and out three times without loading again, and lets go when far away', async () => {
		const door = createDoor(game);

		door.prepare();
		door.prepare();
		expect(door.isReady).toBe(false);
		// not ready: nothing happens
		await door.enter();
		// not from the garden: not listened to
		say('ready', {});
		expect(door.isReady).toBe(false);
		expect(steps).toEqual([]);
		say('ready');

		const first = frame;

		for (let i = 0; i < 3; i++) {
			expect(door.isReady).toBe(true);

			const back = door.enter();

			expect(frame.style.opacity).toBe('1');
			// nobody is thrown out while in
			door.release();
			say('surface');
			await back;
			expect(frame.style.opacity).toBe('0');
			expect(steps.splice(0)).toEqual(Whole);
		}

		expect(frame).toBe(first);
		door.release();
		expect(steps).toEqual(['close', 'gone']);
		expect(door.isReady).toBe(false);
		expect(listeners.size).toBe(0);
		// and near again
		door.prepare();
		expect(frame).not.toBe(first);
		say('ready');
		expect(door.isReady).toBe(true);
		door.release();
	});

	it('takes one in again after another level of detail, and out when that does not come', async () => {
		const door = createDoor(game);

		door.prepare();
		say('ready');

		const back = door.enter();

		frame.onload();
		say('ready');
		expect(steps.splice(0)).toEqual(['pause', 'enter', 'focus', 'enter', 'focus']);
		garden.seconds = 0.1;
		frame.onload();
		await back;
		expect(steps).toEqual(['up', 'go on', 'close', 'gone']);
		steps.length = 0;
		door.prepare();
		expect(steps).toEqual([]);
		expect(door.isReady).toBe(false);
	});

	it.each([
		['the garden does not start', (): void => say('failed')],
		['the site answers with another page', (): void => {
			frame.contentDocument = {getElementById: (): unknown => null};
			frame.onload();
		}]
	])('stays in the water of the reef once and for all when %s', async (_, happens) => {
		const door = createDoor(game);

		door.prepare();
		happens();
		expect(steps).toEqual(['close', 'gone']);
		door.prepare();
		say('ready');
		expect(door.isReady).toBe(false);
	});

	it('does not wait for ever, but gives a tab nobody looks at its time', async () => {
		const door = createDoor(game);

		garden.seconds = 0.05;
		(document as any).hidden = true;
		door.prepare();
		await new Promise(done => setTimeout(done, 180));
		expect(steps).toEqual([]);
		(document as any).hidden = false;
		await new Promise(done => setTimeout(done, 120));
		expect(steps).toEqual(['close', 'gone']);
	});

	it('gives the game back when the graphics card is gone, or the garden cannot be entered', async () => {
		const door = createDoor(game);

		door.prepare();
		say('ready');

		const back = door.enter();

		say('failed');
		await back;
		expect(steps).toEqual(['pause', 'enter', 'focus', 'up', 'go on', 'close', 'gone']);
		expect(door.isReady).toBe(false);

		const other = createDoor(game);

		steps.length = 0;
		other.prepare();
		say('ready');
		frame.contentWindow = {...inside, enterGarden: undefined};
		await other.enter();
		expect(steps).toEqual(['pause', 'up', 'go on', 'close', 'gone']);
	});

	it('has a way back for a finger on a phone, and remembers there what went wrong', async () => {
		const told: string[] = [];
		const record = {isBroken: false, hold: (is: boolean): number => told.push(`${is}`), fail: (): number => told.push('fail')};
		const door = createDoor({...game, record} as any);

		door.prepare();
		say('ready');
		expect(told).toEqual(['true']);

		const first = door.enter();

		made.find(e => e.dataset.garden === 'back').onclick();
		await first;
		expect(steps).toEqual(Whole);
		expect(door.isReady).toBe(true);
		expect(told).toEqual(['true']);
		door.release();
		expect(told.splice(0)).toEqual(['true', 'false']);
		steps.length = 0;
		door.prepare();
		say('ready');

		const second = door.enter();

		// too slow, or the graphics card is gone
		say('failed');
		await second;
		expect(told).toEqual(['true', 'fail', 'false']);
		door.prepare();
		expect(door.isReady).toBe(false);
	});

	it('has no such button on a computer', async () => {
		const door = createDoor(game);

		door.prepare();
		say('ready');

		const back = door.enter();

		expect(made.some(e => e.dataset.garden)).toBe(false);
		say('surface');
		await back;
	});
});

describe('what a phone remembers of the garden', () => {
	const keep = (): Pick<Storage, 'getItem' | 'setItem'> => {
		let kept: string = null;

		return {getItem: () => kept, setItem: (_, value): void => {
			kept = value;
		}};
	};
	const Day = 24 * 3600e3;

	it('does not go in again after the page was closed from outside, for a month', () => {
		const storage = keep();
		const first = createGardenRecord(storage, () => 0);

		expect(first.isBroken).toBe(false);
		first.hold(true);
		// the page is gone without a word
		expect(createGardenRecord(storage, () => Day).isBroken).toBe(true);
		expect(createGardenRecord(storage, () => 20 * Day).isBroken).toBe(true);
		expect(createGardenRecord(storage, () => 40 * Day).isBroken).toBe(false);
	});

	it('goes in again after an ordinary end, and not after a failure', () => {
		const storage = keep();
		const first = createGardenRecord(storage, () => 0);

		first.hold(true);
		first.hold(false);

		const second = createGardenRecord(storage, () => 1);

		expect(second.isBroken).toBe(false);
		second.hold(true);
		second.fail();
		second.hold(false);
		expect(createGardenRecord(storage, () => 2).isBroken).toBe(true);
	});

	it('works without storage, and leaves out phones that say they are small', () => {
		const record = createGardenRecord(null);

		record.hold(true);
		expect(record.isBroken).toBe(false);
		expect([2, 3, 4, 8, undefined].map(isTooSmall)).toEqual([true, true, false, false, false]);
	});
});
