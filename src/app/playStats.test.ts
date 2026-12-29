import {attach, broken, frame, isTestTraffic, step} from './playStats';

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
