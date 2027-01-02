import {CrashTrail, Gone, takeNotes} from "./crashTrail";

const createStorage = (all: Record<string, string>): any => ({
	get length(): number {
		return Object.keys(all).length;
	},
	key: (i: number): string => Object.keys(all)[i],
	getItem: (key: string): string => all[key] ?? null,
	setItem: (key: string, value: string): void => {
		all[key] = value;
	},
	removeItem: (key: string): void => {
		delete all[key];
	}
});
const note = (at: number, visible: boolean = true): string => JSON.stringify({at, visible, tabs: 1, short: `s${at}`, text: 't'});

const shorts = (notes: Gone[]): string[] => notes.map(({short, ending}) => `${short} ${ending}`);

test('the notes of pages that are gone are taken, the newest first; that of a living one is left', () => {
	const all = {'tiecuo-alive-a': note(1), 'tiecuo-alive-b': note(3), 'tiecuo-alive-c': note(9), settings: '{}'};

	expect(shorts(takeNotes(createStorage(all), ['tiecuo-alive-c']))).toEqual(['s3 crash', 's1 crash']);
	expect(Object.keys(all)).toEqual(['tiecuo-alive-c', 'settings']);
});

test('a page gone behind another tab leaves its note too, told apart from one the browser threw away', () => {
	const take = (own: string | null, isDiscarded?: boolean | null): string[] => shorts(takeNotes(createStorage({
		'tiecuo-alive-a': note(5, false), 'tiecuo-alive-b': '{'
	}), [], own, isDiscarded));

	// its own tab has been opened again and the browser knows nothing of throwing it away
	expect(take('tiecuo-alive-a', false)).toEqual(['s5 crash']);
	expect(take('tiecuo-alive-a', true)).toEqual(['s5 discard']);
	// Safari does not say, and a phone does it without the browser
	expect(take('tiecuo-alive-a', null)).toEqual(['s5 unknown']);
	// found by another tab: that one cannot know
	expect(take(null, true)).toEqual(['s5 unknown']);
	expect(take('tiecuo-alive-x', false)).toEqual(['s5 unknown']);
});

test('several that went together are all told, a crash before the others, and not without end', () => {
	const all = Object.fromEntries([note(1), note(8, false), note(9, false), note(2), note(7, false)].map((text, i) => [`tiecuo-alive-${i}`, text]));

	expect(shorts(takeNotes(createStorage(all), []))).toEqual(['s2 crash', 's1 crash', 's9 unknown', 's8 unknown']);
	expect(Object.keys(all)).toEqual([]);
});

/** A tab of a browser with locks; what it shares with the other tabs is passed in */
function openTab(local: Record<string, string>, held: string[], session: Record<string, string> = {}, more: object = {}): {page: any; hide: () => void} {
	const heard: Record<string, () => void> = {};
	const page = {
		visibilityState: 'visible', wasDiscarded: false, ...more,
		addEventListener: (type: string, listener: () => void): void => {
			heard[type] = listener;
		}
	};
	Object.assign(globalThis, {
		document: page, window: {}, localStorage: createStorage(local), sessionStorage: createStorage(session), addEventListener: page.addEventListener
	});
	Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {locks: {
		request: (name: string, hold: () => void): void => {
			held.push(name);
			hold();
		},
		query: async () => ({held: held.map(name => ({name}))})
	}}});

	return {page, hide: (): void => {
		page.visibilityState = 'hidden';
		heard.visibilitychange();
	}};
}

describe('a whole life of a tab', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	test('the note is there from the first moment, says at once that it went behind, and its own tab finds it', async () => {
		const local: Record<string, string> = {};
		const session: Record<string, string> = {};
		const held: string[] = [];
		const {hide} = openTab(local, held, session);
		const found: Gone[][] = [];

		// nothing has been drawn yet, no renderer, no frame
		await new CrashTrail().start(tabs => ({short: `tabs ${tabs}`, text: 'loading'}), notes => found.push(notes));
		expect(found).toEqual([]);
		expect(JSON.parse(Object.values(local)[0])).toMatchObject({visible: true, short: 'tabs 1'});
		hide();
		expect(JSON.parse(Object.values(local)[0])).toMatchObject({visible: false});

		// it dies: the lock goes, the note stays
		held.length = 0;
		openTab(local, held, session);
		await new CrashTrail().start(() => ({short: 'new', text: ''}), notes => found.push(notes));
		expect(found.map(shorts)).toEqual([['tabs 1 crash']]);

		// and once more, thrown away by the browser this time
		held.length = 0;
		openTab(local, held, session, {wasDiscarded: true});
		await new CrashTrail().start(() => ({short: 'newer', text: ''}), notes => found.push(notes));
		expect(found.map(shorts)[1]).toEqual(['new discard']);
	});

	test('closed properly: nothing is left, and no beat brings it back', async () => {
		const local: Record<string, string> = {};
		openTab(local, []);
		const trail = new CrashTrail();

		await trail.start(() => ({short: 's', text: 't'}), () => {});
		expect(Object.keys(local)).toHaveLength(1);
		trail.end();
		trail.beat();
		expect(Object.keys(local)).toHaveLength(0);
	});
});
