import {attach, broken, frame, isTestTraffic, stayRange, step} from './playStats';

test('leaving the home page with nothing started is told once, with how long', () => {
	jest.isolateModules(() => {
		const stats = require('./playStats');
		const told: unknown[] = [];
		const now = jest.spyOn(performance, 'now').mockReturnValue(1000);
		stats.attach({event: (name: string, label: string, value: number) => told.push([name, label, value]), playing: (): void => {}, flush: (): void => {}});
		stats.leaveHome();
		stats.step('home');
		now.mockReturnValue(13000);
		stats.leaveHome();
		stats.leaveHome();
		expect(told).toEqual([['step', 'home', 1000], ['stay', '10-30s', 12000]]);
		now.mockRestore();
	});
});

test('who has started has not left the home page', () => {
	jest.isolateModules(() => {
		const stats = require('./playStats');
		const told: string[] = [];
		stats.attach({event: (name: string) => told.push(name), playing: (): void => {}, flush: (): void => {}});
		stats.step('home');
		stats.step('press');
		stats.leaveHome();
		expect(told).toEqual(['step', 'step']);
	});
});

test('a phone tells how it was held on the home page, and the same again when start is pressed', () => {
	const run = (coarse: boolean, width: number, height: number, steps: string[]): string[] => {
		const told: string[] = [];
		const page = {clientWidth: width, clientHeight: height};
		Object.assign(global, {
			document: {documentElement: page, addEventListener: (): void => {}},
			window: {matchMedia: () => ({matches: coarse}), addEventListener: (): void => {}}
		});
		jest.isolateModules(() => {
			const stats = require('./playStats');
			stats.attach({event: (name: string, label: string) => name === 'btn' && told.push(label), playing: (): void => {}, flush: (): void => {}});
			steps.forEach((one, index) => {
				stats.step(one);
				// turned round between the two: still counted with the home page
				if (index === 0) {
					Object.assign(page, {clientWidth: height, clientHeight: width});
				}
			});
		});
		delete (global as any).document;
		delete (global as any).window;

		return told;
	};

	expect(run(true, 390, 844, ['home', 'press'])).toEqual(['home-portrait', 'press-portrait']);
	expect(run(true, 844, 390, ['home'])).toEqual(['home-landscape']);
	// a computer says nothing, and neither does a restart, which skips the home page
	expect(run(false, 1280, 720, ['home', 'press'])).toEqual([]);
	expect(run(true, 390, 844, ['press'])).toEqual([]);
});

test('the ranges of the stay', () => {
	expect([0, 3000, 29999, 60000, 600000].map(stayRange)).toEqual(['0-3s', '3-10s', '10-30s', '1-3m', '3m+']);
});

test('a step is told once, and sent at once', () => {
	const told: string[] = [];
	attach({event: (name, label): number => told.push(`${name} ${label}`), playing: (): void => {}, flush: (): number => told.push('sent')});
	step('home');
	step('home');
	step('press');
	expect(told).toEqual(['step home', 'sent', 'step press', 'sent']);
});

test('only the public site, in a hand-driven browser, without ?debug, counts as players', () => {
	expect(isTestTraffic('tiecuo.pages.dev', '', false)).toBe(false);
	expect(isTestTraffic('tin.jovenven.com', '', false)).toBe(false);
	expect(isTestTraffic('tiecuo.pages.dev', '', true)).toBe(true);
	expect(isTestTraffic('tiecuo.pages.dev', '?debug', false)).toBe(true);
	expect(isTestTraffic('abc.tiecuo.pages.dev', '', false)).toBe(true);
	expect(isTestTraffic('localhost', '', false)).toBe(true);
});

test('a crawler is not a player, a phone, the Threads browser or a foreign one is (#1579)', () => {
	const by = (ua: string): boolean => isTestTraffic('tin.jovenven.com', '', false, ua);
	expect(by('Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0 Safari/537.36')).toBe(true);
	expect(by('Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) Chrome/120.0 Mobile Safari/537.36 (compatible; Googlebot/2.1)')).toBe(true);
	expect(by('Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/128.0 Safari/537.36')).toBe(true);
	expect(by('Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36')).toBe(false);
	expect(by('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Barcelona 300.0')).toBe(false);
	expect(by('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0')).toBe(false);
});

test('the reason of a broken picture goes with the first one only', () => {
	const told: string[] = [];
	attach({event: (name, label): number => told.push(`${name} ${label}`), playing: (): void => {}, flush: (): void => {}});
	broken('lost');
	broken('start');
	expect(told).toEqual(['broke lost', 'step broken']);
});

test('how smooth it was is told once, without the first seconds and without a request of its own', () => {
	const told: string[] = [];
	attach({event: (name, label, value): number => told.push(`${name} ${value}`), playing: (): void => {}, flush: (): number => told.push('sent')});

	for (let i = 0; i < 100; i++) {
		frame(1 / 20); // building the street, slow
	}

	frame(60); // back from another page

	for (let i = 0; i < 2000; i++) {
		frame(1 / 30);
	}

	expect(told).toEqual(['fps 30']);
});

test('who leaves before the frames are counted says what there is, with the seconds it covers', () => {
	jest.isolateModules(() => {
		(global as any).COMMIT_SHA = 'abc1234def';
		const stats = require('./playStats');
		const told: string[] = [];
		stats.attach({event: (name: string, label: string, value: number): number => told.push(`${name} ${label} ${value}`), playing: (): void => {}, flush: (): void => {}});
		const play = (seconds: number, fps: number): void => {
			for (let i = 0; i < seconds * fps; i++) {
				stats.frame(1 / fps);
			}
		};

		stats.leaveEarly(); // nothing drawn yet
		play(3.5, 10);
		stats.leaveEarly();
		stats.leaveEarly(); // the same again is not told twice
		play(9.5, 20);
		stats.leaveEarly();
		play(20, 20);
		stats.leaveEarly(); // fully counted: only the full reading
		expect(told.map(one => one.replace(/ \d+$/, ''))).toEqual(['fps_warm 3 abc1234', 'fps_part 7 abc1234', 'fps abc1234']);
		expect(told[0]).toBe('fps_warm 3 abc1234 10');
		expect(told[2]).toBe('fps abc1234 20');
		delete (global as any).COMMIT_SHA;
	});
});

test('who leaves while waiting says how long, on the home page or in the game nothing', () => {
	jest.isolateModules(() => {
		const fresh = require('./playStats');
		const told: string[] = [];
		fresh.attach({event: (name: string, label: string): number => told.push(`${name} ${label}`), playing: (): void => {}, flush: (): void => {}});
		fresh.step('home');
		fresh.leave();
		fresh.step('press');
		fresh.leave();
		fresh.leave();
		expect(told).toEqual(['step home', 'step press', 'gone press']);
	});
});

test('a failure says which kind, what drew and a short reason, and the next try that gets in is told', () => {
	jest.isolateModules(() => {
		const kept: Record<string, string> = {};
		(global as any).sessionStorage = {getItem: (k: string): string => kept[k] ?? null, setItem: (k: string, v: string): string => kept[k] = v, removeItem: (k: string): boolean => delete kept[k]};
		const stats = require('./playStats');
		const told: string[] = [];
		stats.attach({event: (name: string, label: string): number => told.push(`${name} ${label}`), playing: (): void => {}, flush: (): void => {}});
		stats.setDrawsWith('webgpu');
		stats.failed('lost', false, 'vkQueueSubmit failed with VK_ERROR_DEVICE_LOST');
		stats.step('in');
		expect(told).toEqual(['fail lost-load webgpu web VK_ERROR_DEVICE_LOST', 'step in', 'recovered lost-load']);
		expect(stats.shortReason(new Error('bad https://a.example/x?id=1 code 42'))).toBe('bad code #');
		delete (global as any).sessionStorage;
	});
});
