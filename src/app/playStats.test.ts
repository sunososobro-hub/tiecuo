import {attach, isTestTraffic, noteFailed, noteLost, stayRange, step} from './playStats';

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

test('why the picture stopped is counted before it, in the same sending', () => {
	const told: string[] = [];
	attach({event: (_, label): number => told.push(label), playing: (): void => {}, flush: (): number => told.push('sent')});
	noteLost(false);
	step('in');
	noteLost(false);
	noteLost(true);
	noteFailed('it does not start');
	noteFailed(new Error('Error creating WebGL context.'));
	noteFailed('something else');
	step('broken');
	expect(told).toEqual(['lost-load', 'in', 'sent', 'lost-play', 'lost-away', 'fail-slow', 'fail-gpu', 'fail-other', 'broken', 'sent']);
});
