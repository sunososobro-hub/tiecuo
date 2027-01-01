import {takeNote} from "./crashTrail";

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

test('the note of a page that is gone is taken, that of a living one is left', () => {
	const all = {'tiecuo-alive-a': note(1), 'tiecuo-alive-b': note(3), 'tiecuo-alive-c': note(9), settings: '{}'};

	expect(takeNote(createStorage(all), ['tiecuo-alive-c']).short).toBe('s3');
	expect(Object.keys(all)).toEqual(['tiecuo-alive-c', 'settings']);
});

test('a page thrown away behind, or a note half written, is no crash', () => {
	const all = {'tiecuo-alive-a': note(1, false), 'tiecuo-alive-b': '{'};

	expect(takeNote(createStorage(all), [])).toBeNull();
	expect(Object.keys(all)).toEqual([]);
});
