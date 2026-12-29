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
