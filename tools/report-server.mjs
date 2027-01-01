// The server of the problem reports (#826) on a real SQLite in memory: node tools/report-server.mjs (Node 22 and up)
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';
import {Sql, saveShot} from './reports.mjs';

const {outputFiles} = await build({entryPoints: ['functions/api/report.js'], bundle: true, format: 'esm', write: false});
const {onRequest} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const sqlite = new DatabaseSync(':memory:');
const exec = (sql, a = []) => sqlite.prepare(sql)
	.all(Object.fromEntries([...sql.matchAll(/\?(\d+)/g)].map(m => ['?' + m[1], a[m[1] - 1]]))).map(r => ({...r}));
const statement = (sql, a = []) => ({sql, a, bind: (...b) => statement(sql, b), all: async () => ({results: exec(sql, a)})});
const env = {BOARD: {prepare: statement, batch: async list => list.forEach(s => exec(s.sql, s.a))}};
let address = 0;
const post = async (body, ip = `192.0.2.${++address % 250}`) => {
	const request = new Request('https://t.test/api/report', {method: 'POST', body: JSON.stringify(body), headers: {'cf-connecting-ip': ip}});
	const r = await onRequest({env, request});

	return {status: r.status, ...await r.json()};
};
const picture = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(100000);
const rows = () => exec('SELECT * FROM pm_report');

const data = {
	version: '2026-12-29 18:00 · abcdef0', second: 16, mode: '當殭屍', gpu: 'apple (WebGPU)',
	errors: ['load https://x.test/15/27430/14000.pbf?key=s3cret&lat=25.0337 failed at 25.0337, 121.5645'],
	name: '王小明', save: {money: 1}, location: [25.0337, 121.5645], url: 'https://x.test/?at=25.0337', ip: '203.0.113.9', player: 'f'.repeat(32)
};
const sent = await post({data, note: '在 25.0337,121.5645 斷的，看 https://x.test/a?token=abc ，信 a@b.tw，電話 0912-345-678', name: '王小明'}, '198.51.100.4');
assert.equal(sent.status, 200);
assert.match(sent.code, /^[2-9A-Z]{6}$/);
// The time is a clock in milliseconds: its digits can happen to be those of a secret (…0912)
const stored = JSON.stringify(rows().map(({at, ...rest}) => {
	assert.ok(Number.isInteger(at) && Math.abs(Date.now() - at) < 60e3, `at is no clock: ${at}`);
	return rest;
}));
for (const secret of ['王小明', '25.03', '121.56', 's3cret', 'token', 'a@b.tw', '0912', '27430', 'x.test', '203.0.113.9', '198.51.100.4', 'money', 'ffffffff']) {
	assert.ok(!stored.includes(secret), `${secret} got in: ${stored}`);
}

assert.equal((await post({data: {name: '王小明'}})).status, 400, 'nothing of the list in it');
assert.equal((await post({data, shot: 'data:image/png;base64,AAAA'})).status, 400, 'pictures only, as JPEG');
assert.equal((await post({data, shot: picture + 'A'.repeat(60000)})).status, 413, 'too large a picture');
const shot = await post({data, shot: picture});
assert.equal(shot.status, 200);
assert.equal(exec(Sql.latest).find(r => r.code === shot.code).shot, picture.length);
assert.throws(() => saveShot(shot.code, picture, '.'), /公開庫/);
exec(`DELETE FROM pm_report WHERE code='${shot.code}'`);
const statuses = [];
for (let i = 0; i < 7; i++) {
	statuses.push((await post({data}, '198.51.100.9')).status);
}
assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429, 429], 'one address');

assert.deepEqual(exec(Sql.kinds).map(r => r.n), [6]);
assert.deepEqual(exec(Sql.cards), [{gpu: 'apple (WebGPU)', n: 6}]);
assert.equal(exec(Sql.latest).length, 6);

exec(`UPDATE pm_report SET at=at-${61 * 86400e3}`);
await post({data});
assert.equal(rows().length, 1, 'the old ones are gone');
exec(`UPDATE pm_report SET at=at-${61 * 86400e3}`);
exec(Sql.clear(60));
assert.equal(rows().length, 0);

for (let i = 0; i < 200; i++) {
	await post({data});
}
assert.equal((await post({data})).error, 'full', 'all players in a day');
assert.equal((await onRequest({env: {}, request: new Request('https://t.test/api/report', {method: 'POST', body: '{}'})})).status, 503, 'no database');
assert.equal((await onRequest({env, request: new Request('https://t.test/api/report')})).status, 405, 'no way to read');
console.log('report server: ok');
