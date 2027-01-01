import {AskAfter, countFails, describe as tell, LightAfter, readStart, Start, wantsLight} from "./startRecord";
import {getNextTry} from "./three/engineChoice";

const start = (more: Partial<Start> = {}): Start => (
	{step: '遊戲中', seconds: 20, open: true, fails: 0, light: false, engine: 'WebGPU', note: '', at: 1000, ...more}
);

test('a page that was closed from outside while somebody played counts as a bad start', () => {
	expect(countFails(null, 2000)).toBe(0);
	expect(countFails(start(), 2000)).toBe(1);
	expect(countFails(start({fails: 1}), 2000)).toBe(2);
	// left by the player, or it had lasted long enough
	expect(countFails(start({open: false}), 2000)).toBe(0);
	expect(countFails(start({open: false, fails: 2}), 2000)).toBe(2);
	// yesterday says nothing about today
	expect(countFails(start({fails: 3}), 3 * 24 * 3600e3)).toBe(0);
});

test('two bad starts bring the light picture to a phone, and it stays', () => {
	expect(wantsLight('', true, start(), LightAfter - 1)).toBe(false);
	expect(wantsLight('', true, start(), LightAfter)).toBe(true);
	expect(wantsLight('', true, start({light: true}), 0)).toBe(true);
	// a computer keeps its picture
	expect(wantsLight('', false, start({light: true}), AskAfter)).toBe(false);
	// the address has the last word
	expect(wantsLight('?light=0', true, start({light: true}), LightAfter)).toBe(false);
	expect(wantsLight('?light=1', false, null, 0)).toBe(true);
});

test('what is kept may be rubbish, or not be allowed to be read', () => {
	const read = (text: string): Start | null => readStart({getItem: () => text});

	expect(read(null)).toBeNull();
	expect(read('{')).toBeNull();
	expect(read('{"step":1}')).toBeNull();
	expect(read(JSON.stringify(start()))).toEqual(start());
	expect(readStart({getItem: () => {
		throw new Error('not allowed');
	}})).toBeNull();
});

test('?debug tells how far the last start got', () => {
	expect(tell(start({note: 'out of memory', fails: 1}))).toBe('上次：遊戲中 20 秒｜突然斷掉｜WebGPU｜一般畫質｜先前連續失敗 1 次｜out of memory');
	expect(tell(start({step: '載入', seconds: 0, open: false, engine: ''}))).toBe('上次：載入｜正常離開｜還沒開始畫｜一般畫質｜先前連續失敗 0 次');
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
	const page = {addEventListener: (): void => null};

	Object.assign(global, {
		window: {...page, matchMedia: () => ({matches: true}), localStorage: {
			getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value)
		}},
		document: {...page, visibilityState: 'visible'},
		location: {search: ''}
	});

	const load = (): typeof import('./startRecord').default => {
		let record: typeof import('./startRecord').default;

		jest.isolateModules(() => record = require('./startRecord').default);

		return record;
	};

	try {
		const first = load();

		expect(first.isLight).toBe(false);
		first.play(1);
		first.lose('lost');
		expect(load().isLight).toBe(true);

		// after two minutes in the game it says nothing about the picture
		kept.clear();
		const long = load();

		for (let i = 0; i < 121; i++) {
			long.play(1);
		}

		long.lose('lost');
		expect(load().isLight).toBe(false);
	} finally {
		for (const name of ['window', 'document', 'location']) {
			delete (global as any)[name];
		}
	}
});
