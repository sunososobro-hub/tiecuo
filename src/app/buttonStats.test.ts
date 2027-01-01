import * as fs from 'fs';
import * as path from 'path';
import Config from './Config';
import {Buttons} from './playStats';
import {onRequest} from '../../functions/api/ev.js';
import {createStats} from '../../partmoor/net/stats.js';
import * as config from '~/resources/config.json';

const {DatabaseSync} = (process as any).getBuiltinModule('node:sqlite');

function createD1(): {db: any; sqlite: any} {
	const sqlite = new DatabaseSync(':memory:');
	const prepare = (sql: string, values: unknown[] = []): any => ({
		bind: (...more: unknown[]): any => prepare(sql, more),
		run: async (): Promise<unknown> => sqlite.prepare(sql).run(...values),
		all: async (): Promise<unknown> => ({results: sqlite.prepare(sql).all(...values)})
	});

	return {db: {prepare, batch: async (all: any[]): Promise<void> => {
		for (const one of all) {
			await one.run();
		}
	}}, sqlite};
}

test('the server keeps the buttons of the list and no made-up name', async () => {
	const {db, sqlite} = createD1();
	const body = {game: 'tiecuo', id: '0123456789abcdef', ev: [['btn', 'home-infect'], ['btn', 'me@example.com'], ['btn'], ['step', 'press', 5000]]};
	const answer = await onRequest({request: new Request('https://tiecuo.pages.dev/api/ev', {method: 'POST', body: JSON.stringify(body)}), env: {BOARD: db}});

	expect(answer.status).toBe(204);
	expect(sqlite.prepare('SELECT name,label,n FROM pm_event ORDER BY name').all().map((row: object) => ({...row})))
		.toEqual([{name: 'btn', label: 'home-infect', n: 1}, {name: 'step', label: 'press', n: 1}]);
	// the way of the visit is still kept
	expect(sqlite.prepare('SELECT press FROM pm_path').get().press).toBe(5000);
});

test('a button is told once a visit', () => {
	jest.isolateModules(() => {
		const stats = require('./playStats');
		const told: string[] = [];
		stats.attach({event: (name: string, label: string) => told.push(`${name} ${label}`), playing: (): void => {}, flush: (): void => {}});
		stats.pressed('home-infect');
		stats.pressed('home-infect');
		stats.pressed('mute');
		expect(told).toEqual(['btn home-infect', 'btn mute']);
	});
});

test('the counter lets the early readings out, and with ?nostats=1 nothing at all', () => {
	const run = (search: string): string[] => {
		const sent: string[] = [];
		const kept: Record<string, string> = {};
		const globals: Record<string, unknown> = {
			document: {hidden: false, referrer: '', addEventListener: (): void => {}},
			location: {protocol: 'https:', hostname: 'tiecuo.pages.dev', search},
			localStorage: {getItem: (k: string): string => kept[k] ?? null, setItem: (k: string, v: string): string => kept[k] = v},
			navigator: {language: 'zh-TW', sendBeacon: (): boolean => true},
			matchMedia: (): object => ({matches: true}),
			addEventListener: (): void => {},
			Blob: class { public constructor(parts: string[]) { sent.push(parts[0]); } }
		};
		const before = Object.keys(globals).map(name => [name, Object.getOwnPropertyDescriptor(global, name)] as const);
		Object.entries(globals).forEach(([name, value]) => Object.defineProperty(global, name, {value, configurable: true, writable: true}));
		jest.useFakeTimers();

		try {
			const counter = createStats({game: 'tiecuo'});
			counter.event('fps_part', '7 abc1234', 20);
			counter.event('fps_warm', '3 abc1234', 12);
			counter.flush();
		} finally {
			jest.useRealTimers();
			before.forEach(([name, was]) => was ? Object.defineProperty(global, name, was) : delete (global as any)[name]);
		}

		return sent;
	};

	expect(run('').join('')).toContain('["fps_part","7 abc1234",20],["fps_warm","3 abc1234",12]');
	expect(run('?nostats=1')).toEqual([]);
});

const sources = (folder: string): string[] => fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
	const full = path.join(folder, entry.name);

	return entry.isDirectory() ? sources(full) : /(?<!\.test)\.tsx?$/.test(entry.name) ? [full] : [];
});

test('every name written in the game is on the list', () => {
	const written = sources(__dirname).flatMap(file => Array.from(fs.readFileSync(file, 'utf8').matchAll(
		/(?:data-stat=['"]|dataset\.stat = '|pressed\(')([A-Za-z-]+)(?=['"](?!\s*\+))/g
	), match => match[1]));

	expect(written.length).toBeGreaterThan(60);
	expect(written.filter(name => !(Buttons as readonly string[]).includes(name))).toEqual([]);
});

test('every row and link of the home page is on the list', () => {
	const {modes, corners} = config.home as PartmoorHomeLayout;
	const rows = modes.flatMap(mode => mode.items ?? [mode]).concat(corners['top-right'] as never[]);
	const names = rows.flatMap(({stat}) => stat ?? []);

	expect(names.length).toBeGreaterThan(8);
	expect(names.filter(name => !(Buttons as readonly string[]).includes(name))).toEqual([]);
});

test('every setting with a row of buttons is on the list', () => {
	const rows = Object.entries(Config.SettingsSchema as Record<string, {status?: string[]}>)
		.filter(([key, entry]) => entry.status && key !== 'labels' && key !== 'terrainHeight')
		.map(([key]) => `setting-${key}`);

	expect(rows.filter(name => !(Buttons as readonly string[]).includes(name))).toEqual([]);
});

test('a visit says which game it got into, and only 當殭屍 counts a first bite', () => {
	const run = (mode: 'infect' | 'duel'): string[] => {
		const told: string[] = [];

		jest.isolateModules(() => {
			const stats = require('./playStats');
			stats.attach({event: (name: string, label: string) => name === 'btn' && told.push(label), playing: (): void => {}, flush: (): void => {}});
			stats.setMode(mode);
			stats.step('in');
			stats.step('bite');
		});

		return told;
	};

	expect(run('infect')).toEqual(['in-infect', 'bite-infect']);
	expect(run('duel')).toEqual(['in-duel']);
});
