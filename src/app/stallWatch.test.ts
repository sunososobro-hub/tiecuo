import {attach, expectNoHome, isPastLoading, step} from './playStats';
import {showStall, StallMs, watchStall} from './stallWatch';

const event = jest.fn();
// just enough of a page for the box
const nodes: any[] = [];
const node = (): any => {
	const self: any = {
		style: {}, children: [],
		append: (...children: any[]): void => { self.children.push(...children); },
		remove: (): void => { nodes.splice(nodes.indexOf(self), 1); }
	};

	return self;
};
const notice = (): any => nodes.find(n => n.id === 'stall-notice');

beforeAll(() => {
	(global as any).document = {
		hidden: false,
		createElement: node,
		documentElement: {append: (n: any): void => { nodes.push(n); }},
		getElementById: (id: string): any => nodes.find(n => n.id === id) ?? null,
		addEventListener: jest.fn()
	};
	(global as any).window = {addEventListener: jest.fn(), matchMedia: (): {matches: boolean} => ({matches: false})};
	attach({event, playing: jest.fn(), flush: jest.fn()} as any);
});

test('a file that could not be fetched: the box loads again only when asked', () => {
	const reload = jest.fn();

	showStall(reload);
	expect(reload).not.toHaveBeenCalled();
	notice().children[1].onclick();
	expect(reload).toHaveBeenCalledTimes(1);
	notice().remove();
});

test('a file that never answers: told once with where it stopped, and taken away if the home page comes', () => {
	jest.useFakeTimers();
	watchStall().reach('app');
	jest.advanceTimersByTime(StallMs - 1000);
	expect(notice()).toBeUndefined();
	jest.advanceTimersByTime(5000);
	expect(notice()).toBeDefined();
	expect(event.mock.calls.filter(call => call[0] === 'fail')).toEqual([['fail', 'stall app web']]);

	step('home');
	jest.advanceTimersByTime(1000);
	expect(notice()).toBeUndefined();
	jest.useRealTimers();
});

test('a link straight to the map has no home page to wait for', () => {
	expectNoHome();
	expect(isPastLoading()).toBe(true);
});
