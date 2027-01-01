import {describe as tell, Start} from "./startRecord";
import {getNextTry} from "./three/engineChoice";

const start = (more: Partial<Start> = {}): Start => (
	{step: '遊戲中', seconds: 20, open: true, fails: 0, safe: false, about: 'WebGPU', note: '', at: 1000, ...more}
);

// The record itself is partmoor's and tested there; here: what this game hands to it
const Phone = {matches: true};

function browse(kept: Map<string, string>, search = '', phone = Phone): typeof import('./startRecord').default {
	const page = {addEventListener: (): void => null, removeEventListener: (): void => null};
	const localStorage = {
		getItem: (key: string): string => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value)
	};

	Object.assign(global, {
		window: {...page, matchMedia: () => phone, localStorage},
		document: {...page, visibilityState: 'visible'},
		location: {search}
	});

	let record: typeof import('./startRecord').default;

	jest.isolateModules(() => record = require('./startRecord').default);

	return record;
}

afterEach(() => {
	for (const name of ['window', 'document', 'location']) {
		delete (global as any)[name];
	}
});

test('two starts cut off from outside bring the light picture to a phone, and it stays', () => {
	const kept = new Map<string, string>();

	expect(browse(kept).isLight).toBe(false);
	expect(browse(kept).isLight).toBe(false);
	expect(browse(kept).isLight).toBe(true);
	expect(browse(kept).isLight).toBe(true);
	// the address has the last word
	expect(browse(kept, '?light=0').isLight).toBe(false);
});

test('a computer keeps its picture unless the address asks', () => {
	const kept = new Map<string, string>();
	const computer = {matches: false};

	browse(kept, '', computer);
	browse(kept, '', computer);
	expect(browse(kept, '', computer).isLight).toBe(false);
	expect(browse(kept, '?light=1', computer).isLight).toBe(true);
});

test('?debug tells how far the last start got', () => {
	expect(tell(start({note: 'out of memory', fails: 1}))).toBe('上次：遊戲中 20 秒｜突然斷掉｜WebGPU｜一般畫質｜先前連續失敗 1 次｜out of memory');
	expect(tell(start({step: '載入', seconds: 0, open: false, about: ''}))).toBe('上次：載入｜正常離開｜還沒開始畫｜一般畫質｜先前連續失敗 0 次');
});

test('a page that cannot draw tries one other way and then stops', () => {
	const follow = (href: string): string[] => {
		const seen: string[] = [];

		for (let next = href; next && seen.length < 10;) {
			next = getNextTry(next, new URL(next).searchParams.get('light') === '1');
			seen.push(next);
		}

		return seen;
	};

	// a computer and a phone alike (#1065), at the same place
	expect(follow('https://a.b/?fly#1,2')).toEqual(['https://a.b/?fly=&light=1#1,2', null]);
	expect(follow('https://a.b/#1,2')).toEqual(['https://a.b/?light=1#1,2', null]);
	// an old address counts for nothing
	expect(follow('https://a.b/?engine=old')).toEqual(['https://a.b/?engine=old&light=1', null]);
	expect(getNextTry('https://a.b/', true)).toBeNull();
});

test('a phone whose picture was taken away early comes back in the light one (#982)', () => {
	const kept = new Map<string, string>();
	const first = browse(kept);

	expect(first.isLight).toBe(false);
	first.play(1);
	first.lose('lost');
	expect(browse(kept).isLight).toBe(true);

	// after two minutes in the game it says nothing about the picture
	kept.clear();
	const long = browse(kept);

	for (let i = 0; i < 121; i++) {
		long.play(1);
	}

	long.lose('lost');
	expect(browse(kept).isLight).toBe(false);
});
