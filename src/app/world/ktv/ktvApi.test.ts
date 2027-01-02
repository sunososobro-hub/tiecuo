import {onRequest} from '../../../../functions/api/ktv.js';
import * as settings from '~/resources/ktv.json';

const {DatabaseSync} = (process as any).getBuiltinModule('node:sqlite');

const Key = 'secret-key';
const Now = Date.UTC(2027, 0, 2, 12);
const Day = 864e5;
const Official = settings.channels[0].id;

function createD1(): any {
	const sqlite = new DatabaseSync(':memory:');
	const exec = (sql: string, values: unknown[]): object[] => sqlite.prepare(sql)
		.all(Object.fromEntries([...sql.matchAll(/\?(\d+)/g)].map(m => ['?' + m[1], values[Number(m[1]) - 1]]))).map((row: object) => ({...row}));
	const prepare = (sql: string, values: unknown[] = []): any => ({
		bind: (...more: unknown[]): any => prepare(sql, more),
		run: async (): Promise<unknown> => exec(sql, values),
		all: async (): Promise<unknown> => ({results: exec(sql, values)})
	});

	return {prepare, batch: async (all: any[]): Promise<void> => {
		for (const one of all) {
			await one.run();
		}
	}};
}

const video = (id: string, more: {channelId?: string; duration?: string; embeddable?: boolean; blocked?: string[]} = {}): object => ({
	id, snippet: {title: `歌 ${id}`, channelTitle: '頻道', channelId: more.channelId ?? Official, liveBroadcastContent: 'none'},
	contentDetails: {duration: more.duration ?? 'PT4M5S', ...more.blocked && {regionRestriction: {blocked: more.blocked}}},
	status: {embeddable: more.embeddable ?? true, privacyStatus: 'public'}
});

const outside = jest.fn();
const realFetch = global.fetch;
let now = Now;
let address = 0;
let videos: any[] = [];
let BOARD: any;

const reply = (body: unknown, status: number = 200): Response => new Response(JSON.stringify(body), {status});

async function ask(q: string, env: object = {BOARD, YT_API_KEY: Key}, headers: Record<string, string> = {}): Promise<{status: number; body: any; text: string}> {
	// an address of its own each time: the guard counts them for a minute
	const request = new Request(`https://tin.jovenven.com/api/ktv?${new URLSearchParams({q})}`, {headers: {'cf-connecting-ip': `192.0.2.${++address}`, ...headers}});
	const answer = await onRequest({request, env});
	const text = await answer.text();

	return {status: answer.status, body: JSON.parse(text), text};
}

const searches = (): number => outside.mock.calls.filter(([url]) => url.includes('/search?')).length;

beforeEach(() => {
	now = Now;
	BOARD = createD1();
	videos = [video('aaaaaaaaaaa')];
	jest.spyOn(Date, 'now').mockImplementation(() => now);
	jest.spyOn(console, 'error').mockImplementation(() => {});
	outside.mockReset().mockImplementation(async (url: string) => (
		reply({items: url.includes('/search?') ? videos.map(({id}) => ({id: {videoId: id}})) : videos})
	));
	global.fetch = outside as any;
});

afterEach(() => {
	global.fetch = realFetch;
	jest.restoreAllMocks();
});

test('only what an official channel lets others show, and of the length of a song', async () => {
	videos = [
		video('aaaaaaaaaaa'), video('bbbbbbbbbbb', {channelId: 'UCsomebodyelse0000000000'}), video('ccccccccccc', {duration: 'PT1H2M'}),
		video('ddddddddddd', {embeddable: false}), video('eeeeeeeeeee', {blocked: ['TW']}), video('fffffffffff', {duration: 'PT20S'}), video('ggggggggggg')
	];
	const {status, body} = await ask('五月天');

	expect(status).toBe(200);
	expect(body.songs.map(({id}: {id: string}) => id)).toEqual(['aaaaaaaaaaa', 'ggggggggggg']);
	expect(body.songs[0]).toEqual({id: 'aaaaaaaaaaa', title: '歌 aaaaaaaaaaa', channel: '頻道', seconds: 245});
});

test('the same words are asked once, and anew when they are old', async () => {
	await ask('五月天');
	await ask(' 五月天! ');
	expect(searches()).toBe(1);
	now += (settings.freshDays + 1) * Day;
	await ask('五月天');
	expect(searches()).toBe(2);
});

test('the day has its end, at midnight of the Pacific coast', async () => {
	for (let i = 0; i < settings.searchesPerDay; i++) {
		expect((await ask(`song ${i}`)).body.why).toBeUndefined();
	}

	expect((await ask('one more')).body).toMatchObject({songs: [], why: 'full'});
	// what is known is still told
	expect((await ask('song 0')).body.songs).toHaveLength(1);
	expect(searches()).toBe(settings.searchesPerDay);
	// 04:00 there: midnight of UTC is no new day, 20 hours on is one
	now += 13 * 3600000;
	expect((await ask('one more')).body.why).toBe('full');
	now += 8 * 3600000;
	expect((await ask('one more')).body.songs).toHaveLength(1);
});

test('when YouTube fails it is left alone for a while, and the old answer is given', async () => {
	await ask('old');
	now += (settings.freshDays + 1) * Day;
	outside.mockImplementation(async () => reply({error: {errors: [{reason: 'quotaExceeded'}]}}, 403));

	const before = outside.mock.calls.length;

	expect((await ask('old')).body.songs).toHaveLength(1);
	expect((await ask('new')).body).toMatchObject({songs: [], why: 'full'});
	expect(outside.mock.calls.length - before).toBe(1);
	// not kept longer than YouTube allows
	now += 15 * Day;
	expect((await ask('old')).body.why).toBe('full');
});

test('the key is never told, and nothing is asked without one, without a database or for another site', async () => {
	outside.mockImplementation(async (url: string) => {
		throw new Error(url);
	});

	const {text, body} = await ask('x');

	expect(body.why).toBe('down');
	expect(text).not.toContain(Key);
	expect(JSON.stringify((console.error as jest.Mock).mock.calls)).not.toContain(Key);

	outside.mockClear();
	expect((await ask('y', {BOARD})).body.why).toBe('off');
	expect((await ask('y', {YT_API_KEY: Key})).body.why).toBe('off');
	expect((await ask('y', undefined, {'sec-fetch-site': 'cross-site'})).status).toBe(403);
	expect((await ask('!!')).status).toBe(400);
	expect(outside).not.toHaveBeenCalled();
});
