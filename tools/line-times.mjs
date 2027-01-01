// How long a merge into dev waits until main has it (#1278, docs/dev-line.md): median, share within 20 minutes, longest. Reads only.
//   node tools/line-times.mjs <from> [to]     In a full checkout with `gh`. Merges between the two, as 2027-01-02T00:00+08:00; `to` is now when left out
// A merge that is still waiting counts with the time it has waited so far. main merged back into dev is not counted: it is live already
import {execFileSync, spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';

const {isFromMain, pullOf} = createRequire(import.meta.url)('./unblock-plan.js');
const Repo = 'sunososobro-hub/tin-apocalypse', Minute = 6e4;
const [from, to] = [process.argv[2], process.argv[3] ?? Date.now()].map(text => +new Date(text));
if (!(from < to)) throw new Error('node tools/line-times.mjs <from> [to]');

const run = (file, ...words) => execFileSync(file, words, {encoding: 'utf8', maxBuffer: 1e9});
const git = (...words) => run('git', ...words).trim();
git('fetch', '-q', 'origin', 'dev', 'main');

/** Each time main moved, oldest first */
const moves = run('gh', 'api', '--paginate', `repos/${Repo}/activity?ref=refs/heads/main&per_page=100&time_period=month`, '--jq', '.[]|[.timestamp,.after]|@tsv').trim().split('\n')
	.map(line => line.split('\t')).map(([time, sha]) => ({time: +new Date(time), sha})).sort((a, b) => a.time - b.time);
const has = (sha, merge) => spawnSync('git', ['merge-base', '--is-ancestor', merge, sha]).status === 0;
const clock = time => new Date(time + 480 * Minute).toISOString().slice(5, 16).replace('T', ' ');

const merges = git('log', '--first-parent', '--format=%H%x09%ct%x09%s', `--since=${new Date(from).toISOString()}`, 'origin/dev').split('\n').filter(Boolean)
	.map(line => line.split('\t')).map(([sha, time, subject]) => ({sha, time: time * 1000, subject}))
	.filter(({time, subject}) => time >= from && time <= to && pullOf(subject) && !isFromMain(subject)).reverse();
const waits = merges.map(({sha, time, subject}) => {
	const move = moves.find(one => one.time >= time && has(one.sha, sha));
	const wait = ((move?.time ?? Date.now()) - time) / Minute;
	console.log(`${clock(time)}  ${wait.toFixed(1).padStart(6)} 分${move ? '' : '（還在等）'}  #${pullOf(subject)}`);
	return wait;
}).sort((a, b) => a - b);
if (!waits.length) throw new Error('沒有併入');
const middle = (waits[(waits.length - 1) >> 1] + waits[waits.length >> 1]) / 2;
console.log(`\n${clock(from)}～${clock(to)}（UTC+8）：${waits.length} 張，中位數 ${middle.toFixed(0)} 分，20 分內 ${Math.round(100 * waits.filter(wait => wait <= 20).length / waits.length)}%，最久 ${waits.at(-1).toFixed(0)} 分`);
