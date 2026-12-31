import {keepPath, readPath} from '../../functions/_lib/visit-path.js';

const id = '0123456789abcdef';
const games = ['tiecuo'];
// the database of the test is the same SQLite that D1 is; jest does not know the name with `node:` in it
const {DatabaseSync} = (process as any).getBuiltinModule('node:sqlite');

function createD1(): {db: any; sqlite: any} {
	const sqlite = new DatabaseSync(':memory:');
	const prepare = (sql: string, values: unknown[] = []): any => ({
		bind: (...more: unknown[]): any => prepare(sql, more),
		run: async (): Promise<unknown> => sqlite.prepare(sql).run(...values)
	});

	return {db: {prepare}, sqlite};
}

const send = (db: any, ev: unknown[], more: object = {}): Promise<void> =>
	keepPath(new Request('https://tiecuo.pages.dev/api/ev', {method: 'POST', body: JSON.stringify({game: 'tiecuo', id, ev, ...more})}), db, games);

test('one visit is one row, whatever order the requests come in', async () => {
	const {db, sqlite} = createD1();
	await send(db, [['step', 'press', 5000]]);
	await send(db, [['step', 'home', 2100]]);
	await send(db, [['gone', 'press', 9000]]);
	await send(db, [['gone', 'press', 7000], ['step', 'press', 6000]]);
	await send(db, [['fps', '', 31], ['broke', 'lost', null], ['step', 'broken', 40000]]);
	expect(sqlite.prepare('SELECT * FROM pm_path').all().map((row: object) => ({...row}))).toEqual([{
		game: 'tiecuo', id, home: 2100, press: 5000, enter: null, bite: null, over: null, broken: 40000, again: null, gone: 9000, why: 'lost', fps: 31,
		ver: null, fps_part: null, fps_part_secs: null, fps_warm: null, fps_warm_secs: null,
		part_engine: null, part_textures: null, part_models: null, part_shaders: null, part_stand: null, part_street: null
	}]);
});

test('nothing to keep, nothing written; strangers cannot make up names', () => {
	expect(readPath({game: 'tiecuo', id, ev: [['step', 'load', 5]]}, games)).toBeNull();
	expect(readPath({game: 'tiecuo', id, ev: [['step', 'constructor', 5], ['step', 'why', 5], ['broke', 'x'], null, 3]}, games)).toBeNull();
	expect(readPath({game: 'other', id, ev: [['step', 'home', 5]]}, games)).toBeNull();
	expect(readPath({game: 'tiecuo', id: 'x', ev: [['step', 'home', 5]]}, games)).toBeNull();
	expect(readPath({game: 'tiecuo', id, ev: [['step', 'home', -1], ['fps', '', 1e9]]}, games).path).toEqual({fps: 240});
});

test('the frame rate keeps the version of the page, and early readings stay apart from the full one', async () => {
	const {db, sqlite} = createD1();
	await send(db, [['fps_warm', '3 abc1234', 12]]);
	await send(db, [['fps_part', '9 abc1234', 22]]);
	// a late, shorter one does not take its place
	await send(db, [['fps_part', '4 abc1234', 50]]);
	expect(sqlite.prepare('SELECT fps,ver,fps_part,fps_part_secs,fps_warm,fps_warm_secs FROM pm_path').get())
		.toMatchObject({fps: null, ver: 'abc1234', fps_part: 22, fps_part_secs: 9, fps_warm: 12, fps_warm_secs: 3});
	await send(db, [['fps_part', '14 abc1234', 25], ['fps', 'abc1234', 28]]);
	expect(sqlite.prepare('SELECT fps,fps_part,fps_part_secs FROM pm_path').get()).toMatchObject({fps: 28, fps_part: 25, fps_part_secs: 14});
});

test('old pages send no version, and odd ones are not kept', () => {
	expect(readPath({game: 'tiecuo', id, ev: [['fps', '', 30]]}, games).path).toEqual({fps: 30});
	expect(readPath({game: 'tiecuo', id, ev: [['fps', 'me@example.com', 30]]}, games).path).toEqual({fps: 30});
	expect(readPath({game: 'tiecuo', id, ev: [['fps_part', '7 ', 30]]}, games).path).toEqual({fps_part: 30, fps_part_secs: 7});
	expect(readPath({game: 'tiecuo', id, ev: [['fps_part', 'x abc1234', 30], ['fps_warm', '', 9]]}, games)).toBeNull();
});

test('a table from before gets the new columns and keeps its rows', async () => {
	const {db, sqlite} = createD1();
	sqlite.exec('CREATE TABLE pm_path(game TEXT NOT NULL,id TEXT NOT NULL,home INTEGER,press INTEGER,enter INTEGER,bite INTEGER,over INTEGER,broken INTEGER,again INTEGER,gone INTEGER,why TEXT,fps INTEGER,PRIMARY KEY(game,id)) WITHOUT ROWID');
	sqlite.exec(`INSERT INTO pm_path(game,id,home,fps) VALUES('tiecuo','ffffffffffffffff',100,29)`);
	await send(db, [['fps', 'abc1234', 31]]);
	expect(sqlite.prepare('SELECT id,home,fps,ver FROM pm_path ORDER BY id').all().map((row: object) => ({...row}))).toEqual([
		{id, home: null, fps: 31, ver: 'abc1234'},
		{id: 'ffffffffffffffff', home: 100, fps: 29, ver: null}
	]);
});

test('a broken request or database is swallowed', async () => {
	await expect(keepPath(new Request('https://a.b', {method: 'POST', body: '{'}), createD1().db, games)).resolves.toBeUndefined();
	await expect(send({prepare: (): void => {
		throw new Error('down');
	}}, [['step', 'home', 5]])).resolves.toBeUndefined();
});

test('what getting in waited for is kept by part, the first time of each', async () => {
	const {db, sqlite} = createD1();
	await send(db, [['part', 'engine', 900], ['part', 'shaders', 4000]]);
	await send(db, [['part', 'street', 30000], ['part', 'engine', 9999], ['part', 'who', 1]]);
	expect(sqlite.prepare('SELECT part_engine,part_shaders,part_street,part_stand FROM pm_path').get())
		.toMatchObject({part_engine: 900, part_shaders: 4000, part_street: 30000, part_stand: null});
});
