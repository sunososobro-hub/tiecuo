import {readFileSync} from "fs";
import {createDive} from "./garden";
import openGarden from "./gardenDoor";
import {SnorkelConfig} from "~/lib/scenery/snorkel";

jest.mock("~/app/systems/ControlsSystem", () => ({}));

const settle = (): Promise<void> => new Promise(done => setImmediate(done));

describe('into the garden under water (#1118)', () => {
	it('goes in once for each time the eyes go under', async () => {
		const enter = jest.fn(async () => true);
		const dive = createDive(enter);

		dive(false);
		dive(true);
		dive(true);
		await settle();
		// still under when back
		dive(true);
		expect(enter).toHaveBeenCalledTimes(1);
		dive(false);
		dive(true);
		await settle();
		expect(enter).toHaveBeenCalledTimes(2);
	});

	it.each([
		['says no', async (): Promise<boolean> => false],
		['breaks', async (): Promise<boolean> => Promise.reject(new Error('no file'))]
	])('stays in the water of the reef once the garden %s', async (_, enter) => {
		const spy = jest.fn(enter);
		const dive = createDive(spy);
		const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);

		for (let i = 0; i < 3; i++) {
			dive(true);
			await settle();
			dive(false);
		}

		expect(spy).toHaveBeenCalledTimes(1);
		quiet.mockRestore();
	});

	it('has the whole of the author\'s program, his license, and the bridge after it', () => {
		const page: string = jest.requireActual('../../../abyssal-garden/bridge/page.js')();

		expect(page).toContain('Copyright (c) 2026 Maksymilian Dendura');
		expect(page).toContain('Permission is hereby granted');

		for (const file of ['quality', 'math', 'shaders', 'world', 'main', 'audio']) {
			expect(page).toContain(readFileSync(`abyssal-garden/source/src/${file}.js`, 'utf8'));
		}

		expect(page.indexOf('window.closeGarden')).toBeGreaterThan(page.indexOf('function mkSound'));
		// comes in deeper than where one goes out again
		expect(SnorkelConfig.garden.enter).toHaveLength(6);
		expect(SnorkelConfig.garden.enter[1]).toBeLessThan(-3);
	});
});

describe('the door of the garden', () => {
	const steps: string[] = [];
	const listeners: ((e: unknown) => void)[] = [];
	let frame: any = null;
	const inside = {focus: (): number => steps.push('focus'), closeGarden: (): number => steps.push('close')};
	const say = (garden: string, source: unknown = inside): void => listeners.forEach(f => f({source, origin: 'here', data: {garden}}));
	const game = {pause: (is: boolean): number => steps.push(is ? 'pause' : 'go on'), comeUp: (): number => steps.push('up')};
	const later = (): Promise<void> => new Promise(done => setTimeout(done, 1100));

	beforeEach(() => {
		steps.length = listeners.length = 0;
		Object.assign(global, {
			location: {origin: 'here'},
			window: {setTimeout, addEventListener: (_: string, f: () => void) => listeners.push(f), removeEventListener: (): void => undefined, focus: (): void => undefined},
			document: {
				body: {append: (): void => undefined},
				createElement: (tag: string): unknown => {
					const element = {style: {}, getBoundingClientRect: (): void => undefined, remove: (): number => tag === 'iframe' ? steps.push('gone') : 0,
						contentWindow: inside, contentDocument: {getElementById: (): unknown => ({})}};

					frame = tag === 'iframe' ? element : frame;
					return element;
				}
			}
		});
	});
	afterEach(() => ['location', 'window', 'document'].forEach(name => delete (global as any)[name]));

	it('stands still while one is in, lets go of the garden, and comes up', async () => {
		const back = openGarden(game);

		await later();
		expect(steps).toEqual(['pause']);
		// not from the garden: not listened to
		say('surface', {});
		say('ready');
		// told in the middle of the fade
		say('surface');
		expect(await back).toBe(true);
		expect(steps).toEqual(['pause', 'focus', 'close', 'gone', 'up', 'go on']);
	});

	it('does not wait for ever, neither at first nor when another level of detail is loaded', async () => {
		const {garden} = SnorkelConfig;
		const {seconds} = garden;

		garden.seconds = 0.3;

		try {
			expect(await openGarden(game)).toBe(false);
			expect(steps).toEqual(['pause', 'close', 'gone', 'go on']);
			steps.length = listeners.length = 0;

			const back = openGarden(game);

			await new Promise(done => setTimeout(done, 600));
			say('ready');
			await later();
			frame.onload();
			expect(await back).toBe(false);
			expect(steps).toEqual(['pause', 'focus', 'close', 'gone', 'up', 'go on']);
		} finally {
			garden.seconds = seconds;
		}
	});

	it('goes on in the water of the reef when the garden does not start, or the site answers with another page', async () => {
		const back = openGarden(game);

		await later();
		frame.contentDocument = {getElementById: (): unknown => null};
		frame.onload();
		expect(await back).toBe(false);
		expect(steps).toEqual(['pause', 'close', 'gone', 'go on']);
	});
});
