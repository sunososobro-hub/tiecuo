import {readFileSync} from "fs";
import {createDive, getShoreTask, getWaterDistance, isTooSmall} from "./garden";
import createDoor from "./gardenDoor";
import createGardenRecord from "./gardenRecord";
import {createNotice, createStatus, describeStatus, getLine, getReason, getWish} from "./gardenStatus";
import MathUtils from "~/lib/math/MathUtils";
import {toMap} from "~/lib/scenery/island";
import {hasGarden, isSnorkelPlace, SnorkelConfig} from "~/lib/scenery/snorkel";

jest.mock("~/app/systems/ControlsSystem", () => ({}));
jest.mock("~/app/menu/menuState", () => ({}));
jest.mock("~/app/three/gardenLife", () => ({}));

/** `IslandStart` in the island's own meters */
const toIslandStart = {x: 72.5, z: 108};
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

	it('leaves one in the water of the reef only where there is no garden', async () => {
		const enter = jest.fn(async () => undefined);
		const dive = createDive(enter);

		dive(true, false);
		dive(true, false);
		expect(enter).not.toHaveBeenCalled();
		dive(true, true);
		expect(enter).toHaveBeenCalledTimes(1);
		await settle();
	});

	it('is made ready as soon as one stands near the water, as on the quay of the start, not inland, and let go of far away', () => {
		const {garden} = SnorkelConfig;
		const start = toMap(toIslandStart.x, toIslandStart.z);
		const isDeep = (x: number, z: number): boolean => isSnorkelPlace(x, z);

		// without one step
		expect(getShoreTask(getWaterDistance(start.x, start.z, garden.far, isDeep), garden)).toBe('prepare');
		expect([0, garden.near, garden.near + 1, garden.far, garden.far + 1, Infinity].map(at => getShoreTask(at, garden)))
			.toEqual(['prepare', 'prepare', null, null, 'release', 'release']);
	});

	it('is under every sea off the map of 雲蓮島, and on it off the east reef only, as before (#1226)', () => {
		const start = toMap(toIslandStart.x, toIslandStart.z);
		const west = toMap(-900, -950);

		expect(hasGarden(start.x, start.z, -3)).toBe(true);
		expect(hasGarden(west.x, west.z, -3)).toBe(false);
		// 綠島, 小琉球, the north coast: the heights of the island know nothing of them
		for (const [lat, lon] of [[22.65498, 121.47393], [22.35244, 120.38584], [25.28407, 121.519]]) {
			const at = MathUtils.degrees2meters(lat, lon);

			expect(hasGarden(at.x, at.y, null)).toBe(true);
		}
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

	it('does side by side what need not wait: the shaders, the big models and the rock', () => {
		const {text, grower} = jest.requireActual('../../../abyssal-garden/bridge/main.js.patch.js')(main);
		const at = (what: string): number => {
			expect(text).toContain(what);
			return text.indexOf(what);
		};

		expect(at('const piped = Promise.all([')).toBeLessThan(at('growModels(LV);'));
		expect(at('growModels(LV);')).toBeLessThan(at("await say('Sculpting"));
		// waited for only where the first of them draws
		expect(at('] = await piped;')).toBeGreaterThan(at('await growWorld('));
		expect(at('] = await piped;')).toBeLessThan(at('r.setPipeline(pTerrSh)'));
		expect(at('const bgWater = ')).toBeGreaterThan(at('] = await piped;'));
		expect(grower.MESHES).not.toMatch(/\b(D|T|Wd)\b/);
	});

	it('has a quicker length of a vector in the worker, and there only', () => {
		const quick = 'const hypot = (a, b, c = 0, d = 0) => sqrt(';

		expect(page.split(quick)).toHaveLength(2);
		expect(page.indexOf(quick)).toBeLessThan(page.indexOf('const canvas = $('));

		// nobody asks for more than four numbers
		const world = readFileSync('abyssal-garden/source/src/world.js', 'utf8');
		const math = readFileSync('abyssal-garden/source/src/math.js', 'utf8');

		for (const [, inner] of `${world}${math}`.matchAll(/hypot\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) {
			expect(inner.split(',').length).toBeLessThanOrEqual(4);
		}
	});

	it('keeps a world it has grown, and neither works out the rock nor grows anything when it has one (#1281)', () => {
		const {text} = jest.requireActual('../../../abyssal-garden/bridge/main.js.patch.js')(main);
		const order = ['growModels(LV);', 'await wading;', 'const found = await findWorld(LV);', 'if (!found) {\n  const prims', 'POSES, found);',
			'r.setPipeline(pTerrSh)', 'if (!found) keepWorld(', 'o.buf = o.data = 0'].map(what => {
			expect(text).toContain(what);
			return text.indexOf(what);
		});

		expect(order).toEqual([...order].sort((a, b) => a - b));
		// of this very page
		expect(page).toMatch(/const GROWN = '[0-9a-f]{16}';/);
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
		parkGarden: (): number => steps.push('park'), growGarden: (): number => steps.push('grow'), hurryGarden: (): number => steps.push('hurry'), closeGarden: (): number => steps.push('close')
	};
	const keys = new Set<(e: unknown) => void>();
	const find = (what: string): any => made.find(e => e.dataset.garden === what && !e.isGone);
	const say = (garden: string, source: unknown = inside, more: object = {}): void => [...listeners].forEach(f => f({source, origin: 'here', data: {garden, ...more}}));
	const game = {pause: (is: boolean): number => steps.push(is ? 'pause' : 'go on'), comeUp: (): number => steps.push('up')};
	const {garden} = SnorkelConfig;
	const {seconds} = garden;
	const Whole = ['pause', 'enter', 'focus', 'park', 'up', 'go on'];

	beforeEach(() => {
		steps.length = 0;
		listeners.clear();
		keys.clear();
		made.length = 0;
		frame = null;
		Object.assign(global, {
			location: {origin: 'here'},
			window: {
				setTimeout, addEventListener: (type: string, f: () => void) => (type === 'keydown' ? keys : listeners).add(f),
				removeEventListener: (type: string, f: () => void) => (type === 'keydown' ? keys : listeners).delete(f), focus: (): void => undefined
			},
			document: {
				body: {append: (): void => undefined},
				createElement: (tag: string): unknown => {
					const element = {style: {}, dataset: {}, isGone: false,
						remove: (): void => {
							element.isGone = true;

							if (tag === 'iframe') {
								steps.push('gone');
							}
						},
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

	it('makes only the light part ready until someone wades in (#1281)', async () => {
		const held: boolean[] = [];
		const door = createDoor({...game, record: {isBroken: false, why: '', hold: is => held.push(is), fail: () => undefined}});

		garden.seconds = 0.02;
		door.prepare(true);
		expect(frame.src).toMatch(/&wait$/);
		frame.onload();
		say('step', inside, {what: 'Waiting', share: 0.05});
		door.prepare(true);
		// stands on the shore for longer than it may take, and nothing is held against the phone
		await new Promise(done => setTimeout(done, 60));
		expect([door.isOpen, door.isLight, steps, held]).toEqual([true, true, [], []]);

		garden.seconds = seconds;
		door.prepare();
		door.prepare();
		expect([door.isLight, steps, held]).toEqual([false, ['grow'], [true]]);
		// the page may only have come now
		say('step', inside, {what: 'Compiling', share: 0.1});
		expect(steps.splice(0)).toEqual(['grow', 'grow']);
		say('ready');
		expect(door.isReady).toBe(true);
		door.release();
		expect(held).toEqual([true, false]);
		// at once the whole
		door.prepare();
		expect(frame.src).not.toMatch(/wait/);
		door.release();
	});

	it('hands over the fish of the library when they come, fetches them once, and waits for them nowhere (#1314)', async () => {
		const got: unknown[] = [];
		const life = {fish: []} as any;
		let arrive: (life: unknown) => void = null;
		const loadLife = jest.fn(() => new Promise<any>(done => arrive = done));
		const door = createDoor({...game, loadLife});

		Object.assign(inside, {giveLife: (one: unknown): number => got.push(one)});
		door.prepare();
		say('step', inside, {what: 'Compiling', share: 0.1});
		say('ready');
		expect([door.isReady, got]).toEqual([true, []]);
		arrive(life);
		await settle();
		expect(got).toEqual([life]);
		door.release();
		// another page, the same fish
		door.prepare();
		say('step', inside, {what: 'Compiling', share: 0.1});
		expect(got).toEqual([life, life]);
		expect(loadLife).toHaveBeenCalledTimes(1);
		door.release();
		delete (inside as any).giveLife;

		// not even that
		const poor = createDoor({...game, loadLife: () => Promise.reject(new Error('no'))});

		poor.prepare();
		await settle();
		say('ready');
		expect(poor.isReady).toBe(true);
		poor.release();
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

	it('covers the reef for the one who goes under before it is ready, says how far it is, and goes in by itself', async () => {
		const door = createDoor(game);

		door.prepare();
		say('step', inside, {what: 'Growing', share: 0.3});

		const back = door.enter();

		// the game stands still behind the colour, from the same moment on
		expect(steps.splice(0)).toEqual(['pause', 'hurry']);
		expect(find('cover').style.opacity).toBeUndefined();
		expect(made.some(e => !e.isGone && /準備中 30%/.test(e.textContent))).toBe(true);
		expect(frame.style.opacity).toBeUndefined();
		// not let go of under one who waits
		door.release();
		expect(door.status.state).toBe('loading');
		say('step', inside, {what: 'Growing', share: 0.8});
		await new Promise(done => setTimeout(done, 250));
		expect(made.some(e => !e.isGone && /準備中 80%/.test(e.textContent))).toBe(true);
		steps.length = 0;
		say('ready');
		await settle();
		expect(steps.splice(0)).toEqual(['enter', 'focus']);
		expect(frame.style.opacity).toBe('1');
		expect(door.status.state).toBe('in');
		expect(door.status.waited).toBeGreaterThan(0.2);
		// the colour stays under the garden while that fades in; the bar, the button and the keys do not
		expect(find('cover')).toBeDefined();
		expect(find('back')).toBeUndefined();
		expect(keys.size).toBe(0);
		say('surface');
		await back;
		expect(steps).toEqual(['park', 'up', 'go on']);
		expect(find('cover')).toBeUndefined();
		door.release();
	});

	it('takes the one who waits back to the island, with a button and with E or Esc, and goes on getting ready', async () => {
		const door = createDoor(game);
		const kept = {preventDefault: (): void => undefined, stopImmediatePropagation: (): number => steps.push('kept')};

		door.prepare();

		for (const go of [
			(): void => find('back').onclick(),
			(): void => [...keys].forEach(f => f({...kept, code: 'KeyE'})),
			(): void => [...keys].forEach(f => f({...kept, code: 'Escape'}))
		]) {
			const back = door.enter();

			// other keys are none of its business
			[...keys].forEach(f => f({...kept, code: 'KeyW'}));
			expect(steps.splice(0)).toEqual(['pause', 'hurry']);
			go();
			await back;
			expect(steps.splice(0).filter(step => step !== 'kept')).toEqual(['up', 'go on']);
			expect(find('cover').style).toMatchObject({opacity: '0', pointerEvents: 'none'});
			expect(find('back')).toBeUndefined();
			expect(keys.size).toBe(0);
			expect(door.status.state).toBe('loading');
		}

		say('ready');
		expect(door.isReady).toBe(true);
		expect(steps).toEqual([]);
		door.release();
	});

	it('shows the water of the reef to the one who waited when the garden fails or takes too long, there where one went under', async () => {
		const door = createDoor(game);

		garden.seconds = 0.1;
		door.prepare();
		await door.enter();
		expect(steps).toEqual(['pause', 'hurry', 'close', 'gone', 'go on']);
		expect(find('cover').style.opacity).toBe('0');
		expect(getLine(door.status)).toContain('太久');
		expect(door.isOpen).toBe(false);
		// and never again a cover
		steps.length = 0;
		await door.enter();
		expect(steps).toEqual([]);
	});

	it('says how far it is, and why it failed', () => {
		const door = createDoor(game);

		expect(door.status.state).toBe('none');
		expect(door.isOpen).toBe(false);
		door.prepare();
		expect(door.isOpen).toBe(true);
		say('step', inside, {what: 'Growing', share: 0.3});
		expect(door.status).toMatchObject({state: 'loading', share: 0.3, step: 'Growing', why: ''});
		say('failed', inside, {why: 'lost out of memory'});
		expect(door.status).toMatchObject({state: 'failed', why: 'lost out of memory'});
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

		expect(find('back')).toBeUndefined();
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
		second.fail('slow');
		second.hold(false);

		const third = createGardenRecord(storage, () => 2);

		expect(third.isBroken).toBe(true);
		expect(third.why).toBe('slow');
		// asked for in the address
		third.forget();
		expect(createGardenRecord(storage, () => 3).isBroken).toBe(false);
	});

	it('works without storage, and leaves out phones that say they are small', () => {
		const record = createGardenRecord(null);

		record.hold(true);
		expect(record.isBroken).toBe(false);
		expect([2, 3, 4, 8, undefined].map(isTooSmall)).toEqual([true, true, false, false, false]);
	});
});

describe('what is told of the garden', () => {
	it('says under water that it is on its way, or why it does not come, and never puts the reef there without a word', () => {
		expect(getLine({...createStatus('loading'), share: 0.42})).toContain('42%');
		expect(getLine(createStatus('none'))).toContain('0%');
		expect(getLine({...createStatus('loading'), share: 1})).toContain('99%');
		expect(getLine(createStatus('ready'))).toBeNull();
		expect(getLine(createStatus('in'))).toBeNull();
		expect(getLine(createStatus('failed', 'off'))).toBeNull();

		const reasons = ['webgl', 'small', 'broken closed', 'late', 'slow', 'lost why ever', 'page', 'TypeError: x'].map(why => getLine(createStatus('failed', why)));

		expect(new Set(reasons).size).toBe(reasons.length);
		reasons.forEach(line => expect(line).toContain('簡化版'));
		expect(getReason('broken slow')).toContain('上次');
	});

	it('is shown only under water, the reason for a while each time', () => {
		const shown: {textContent: string}[] = [];

		Object.assign(global, {document: {
			body: {append: (e: {textContent: string}): number => shown.push(e)},
			createElement: (): unknown => {
				const element = {style: {}, dataset: {}, textContent: '', remove: (): unknown => shown.splice(shown.indexOf(element), 1)};
				return element;
			}
		}});

		const notice = createNotice();
		const failed = createStatus('failed', 'late');

		notice.update(false, failed, 1);
		expect(shown).toHaveLength(0);
		notice.update(true, createStatus('loading'), 1);
		expect(shown).toHaveLength(1);
		notice.update(true, createStatus('in'), 1);
		expect(shown).toHaveLength(0);
		notice.update(true, failed, 1);
		expect(shown[0].textContent).toContain('太久');
		notice.update(true, failed, 30);
		expect(shown).toHaveLength(0);
		notice.update(false, failed, 1);
		notice.update(true, failed, 1);
		expect(shown).toHaveLength(1);
		delete (global as any).document;
	});

	it('says all of it for ?garden=1', () => {
		expect(['', '?garden=0', '?garden=1', '?mode=relax&garden=retry'].map(getWish)).toEqual([null, null, 'show', 'retry']);

		expect(describeStatus({...createStatus('in'), waited: 0.42}, {})).toContain('上次下潛等了：0.4 秒');

		const text = describeStatus({...createStatus('failed', 'lost memory'), took: 3.21}, {離水: '12 公尺', 記憶體: undefined});

		expect(text.split('\n')).toEqual(['水下世界：失敗', '原因：顯示卡中斷了（lost memory）', '準備花了 3.2 秒', '離水：12 公尺']);
	});
});
