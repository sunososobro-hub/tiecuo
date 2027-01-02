import {cleanQuery, parseSeconds, Song, SongList, writeSeconds} from "./songs";
import * as settings from "~/resources/ktv.json";

const song = (id: string): Song => ({id, title: id, channel: 'c', seconds: 200});

test('the same words are the same search', () => {
	expect(cleanQuery('  五月天　《溫柔》 ')).toBe('五月天 溫柔');
	expect(cleanQuery('ＡＢＣ  Song!')).toBe('abc song');
	expect(cleanQuery('*')).toBe('');
	expect(cleanQuery('唱'.repeat(99))).toHaveLength(40);
});

test('the length of a video', () => {
	expect(['PT4M5S', 'PT1H', 'P1DT1S', 'P0D', undefined].map(parseSeconds)).toEqual([245, 3600, 86401, 0, 0]);
	expect(writeSeconds(245)).toBe('4:05');
});

test('the list: at once, after it, once only, and no more than fit', () => {
	const list = new SongList(2);

	expect(['a', 'b', 'b', 'a', 'c', 'd'].map(id => list.add(song(id)))).toEqual(['now', 'next', 'there', 'there', 'next', 'full']);
	list.raise('c');
	expect(list.next.map(({id}) => id)).toEqual(['c', 'b']);
	list.remove('b');
	expect(list.skip().id).toBe('c');
	expect(list.skip()).toBeNull();
	expect(list.add(song('a'))).toBe('now');
});

test('the channels are ids of YouTube, each once', () => {
	const ids = settings.channels.map(({id}) => id);

	expect(new Set(ids).size).toBe(ids.length);
	ids.forEach(id => expect(id).toMatch(/^UC[\w-]{22}$/));
	// one key has 100 searches a day, and other sites may use it too
	expect(settings.searchesPerDay).toBeLessThanOrEqual(50);
});
