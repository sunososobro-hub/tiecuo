// The server of the zombie list (#801) on a real SQLite in memory: node tools/board-server.mjs (Node 22 and up)
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const load = async (file) => {
	const {outputFiles} = await build({entryPoints: [file], bundle: true, format: 'esm', write: false});
	return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
};
const {onRequest, config} = await load('functions/api/board.js');
const {toScore} = await load('src/lib/game/infectionScore.ts');

const sqlite = new DatabaseSync(':memory:');
const exec = (sql, a) => sqlite.prepare(sql).all(Object.fromEntries([...sql.matchAll(/\?(\d+)/g)].map(m => ['?' + m[1], a[m[1] - 1]]))).map(r => ({...r}));
const statement = (sql, a = []) => ({sql, a, bind: (...b) => statement(sql, b), run: async () => exec(sql, a), all: async () => ({results: exec(sql, a)})});
const env = {BOARD: {prepare: statement, batch: async list => list.forEach(s => exec(s.sql, s.a))}};
config.perMinute = 1000;

const post = async (body) => {
	const r = await onRequest({env, request: new Request('https://t.test/api/board', {method: 'POST', body: JSON.stringify({game: 'tiecuo-infect-mine', ...body})})});
	return {status: r.status, ...await r.json()};
};
const list = async () => (await onRequest({env, request: new Request('https://t.test/api/board?game=tiecuo-infect-mine')})).json();
const player = n => String(n).repeat(32);
/** A round begun so many seconds ago */
const begun = async (ago) => {
	const {run} = await post({do: 'run'});
	exec(`UPDATE pm_run SET t0=t0-${ago * 1000} WHERE id='${run}'`, []);
	return run;
};
const send = (run, n, infected, seconds, more = {}) => post({do: 'score', run, player: player(n), score: toScore(infected, seconds), ...more});

assert.deepEqual(await list(), {top: [], total: 0});
assert.equal((await send(await begun(10), 1, 50, 600)).status, 409, 'less time has passed than it says');
assert.equal((await send(await begun(1e4), 1, 2001, 600)).status, 400, 'more than the island holds');
assert.equal((await send(await begun(1e4), 1, 2000, 60)).status, 400, 'faster than it can be');
const once = await begun(1e4);
assert.equal((await send(once, 1, 100, 600)).rank, 1);
assert.equal((await send(once, 1, 200, 600)).status, 409, 'sent twice');
assert.equal((await send(await begun(1e4), 2, 100, 500)).rank, 1, 'same number, shorter time first');
// who came first is told apart by the millisecond: two sent within one share the place
await new Promise(done => setTimeout(done, 5));
assert.equal((await send(await begun(1e4), 3, 100, 500)).rank, 2, 'a tie: the earlier one stays ahead');
// taken up again days later
const saved = await begun(3 * 86400);
assert.equal((await send(saved, 4, 10, 100, {keep: true})).status, 200);
assert.equal((await send(saved, 5, 1800, 900, {keep: true})).status, 409, 'the round is of one player');
assert.equal((await send(saved, 4, 900, 800)).rank, 1);
assert.equal((await list()).total, 4, 'one line a device');
assert.equal((await post({do: 'name', player: player(4), name: '<img src=x>'})).me.name, '<img src=x', 'kept as text, cut at 10');
assert.equal((await post({do: 'name', player: player(4), name: 'fuck'})).status, 400);
assert.equal((await onRequest({env: {}, request: new Request('https://t.test/api/board?game=tiecuo-infect-mine')})).status, 503, 'no database');
// 「猜地點」 (#1100) has a list of its own: neither shows in the other
const guess = {game: 'tiecuo-guess'};
const guessed = async (ago, n, score) => {
	const {run} = await post({do: 'run', ...guess});
	exec(`UPDATE pm_run SET t0=t0-${ago * 1000} WHERE id='${run}'`, []);
	return post({do: 'score', run, player: player(n), score, ...guess});
};
assert.equal((await guessed(20, 1, 900)).status, 409, 'five questions take longer');
assert.equal((await guessed(100, 1, 1001)).status, 400);
assert.equal((await guessed(100, 1, 87.5)).status, 400);
assert.equal((await guessed(100, 1, toScore(100, 600))).status, 400, 'a zombie score');
assert.equal((await guessed(100, 1, 0)).rank, 1, 'nothing hit is a game too');
assert.equal((await guessed(100, 2, 875)).rank, 1);
assert.equal((await guessed(100, 2, 300)).me.score, 875, 'the best one stays');
assert.equal((await post({do: 'score', run: await begun(1e4), player: player(6), score: 500, ...guess})).status, 409, 'a round of the other list');
assert.equal((await send(await begun(1e4), 6, 0, 500)).status, 400, 'a guess score on the zombie list');
const guesses = await (await onRequest({env, request: new Request('https://t.test/api/board?game=tiecuo-guess')})).json();
assert.deepEqual(guesses.top.map(one => one.score), [875, 0]);
assert.equal((await list()).total, 4, 'the zombie list is as it was');
assert.equal((await post({do: 'run', game: 'toString'})).status, 404);
// too often from one address: the guard in front answers, the list is left alone
let last;
for (let i = 0; i < 61; i++) last = await onRequest({env, request: new Request('https://t.test/api/board?game=tiecuo-infect-mine', {headers: {'cf-connecting-ip': '9.9.9.9'}})});
assert.equal(last.status, 429);
assert.equal((await last.json()).error, 'slow');
console.log('board server: ok');
