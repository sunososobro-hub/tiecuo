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
		game: 'tiecuo', id, home: 2100, press: 5000, enter: null, bite: null, over: null, broken: 40000, again: null, gone: 9000, why: 'lost', fps: 31
	}]);
});

test('nothing to keep, nothing written; strangers cannot make up names', () => {
	expect(readPath({game: 'tiecuo', id, ev: [['step', 'load', 5]]}, games)).toBeNull();
	expect(readPath({game: 'tiecuo', id, ev: [['step', 'constructor', 5], ['step', 'why', 5], ['broke', 'x'], null, 3]}, games)).toBeNull();
	expect(readPath({game: 'other', id, ev: [['step', 'home', 5]]}, games)).toBeNull();
	expect(readPath({game: 'tiecuo', id: 'x', ev: [['step', 'home', 5]]}, games)).toBeNull();
	expect(readPath({game: 'tiecuo', id, ev: [['step', 'home', -1], ['fps', '', 1e9]]}, games).path).toEqual({fps: 240});
});

test('a broken request or database is swallowed', async () => {
	await expect(keepPath(new Request('https://a.b', {method: 'POST', body: '{'}), createD1().db, games)).resolves.toBeUndefined();
	await expect(send({prepare: (): void => {
		throw new Error('down');
	}}, [['step', 'home', 5]])).resolves.toBeUndefined();
});
