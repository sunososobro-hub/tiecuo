import {attach, isTestTraffic, noteFailed, noteLost, step} from './playStats';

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
