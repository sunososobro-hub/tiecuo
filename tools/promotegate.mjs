// The gate before main (issue #993, docs/perf-gate.md): the version about to go live against the one that is live, on the same machine in turns.
//   LIVE=<checkout of main, built> node tools/promotegate.mjs [out folder]     Run in the new version, built too. Playwright and Chrome as for preview.mjs
// Red when anything is worse than live by more than tools/promotegate-compare.js allows: the time of a frame, what a frame draws, the memory, the
// cost of every swapped model and texture, and their pictures. The sheets, the two views and result.json lie in the out folder.
// BUILD=<folder> is another build of the new version. MESHMOOR=<checkout> answers for the online library where it cannot be reached. ONLY=files leaves the game out, ONLY=game the swapped files.
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import openPictures from './promotegate-pictures.mjs';

const {add, AllowedTime, createVerdict, findSwaps, judgePictures, judgeShots, meanOf, pairTimes, weigh, withBeside} = createRequire(import.meta.url)('./promotegate-compare.js');
const root = fileURLToPath(new URL('..', import.meta.url)), {LIVE, MESHMOOR, ONLY} = process.env;
if (!LIVE) throw new Error('LIVE=<checkout of main, built>');
const out = path.resolve(process.argv[2] ?? 'promotegate'), builds = {live: path.resolve(LIVE, 'build'), next: path.resolve(process.env.BUILD || path.join(root, 'build'))};
fs.mkdirSync(out, {recursive: true});
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const verdict = createVerdict(readJSON(path.join(root, 'tools/promotegate-accept.json')));

// The library as players get it now
const Library = 'https://models.jovenven.com/';
const get = async url => {
	for (let i = 0; ; i++) {
		try {
			const response = await fetch(url, {signal: AbortSignal.timeout(60000)});
			if (!response.ok) throw new Error(`${url}: ${response.status}`);
			return response;
		} catch (e) {
			if (i === 2) throw e;
			await new Promise(done => setTimeout(done, 5000));
		}
	}
};
const list = MESHMOOR ? null : (await (await get(`${Library}v/main.json`)).json()).files;
const has = file => (list ? Boolean(list[file]) : fs.existsSync(path.join(MESHMOOR, file)));
const kept = new Map();
const read = file => {
	if (!kept.has(file)) kept.set(file, (async () => {
		if (!has(file)) throw new Error(`Not in the library: ${file}`);
		return MESHMOOR ? fs.readFileSync(path.join(MESHMOOR, file)) : Buffer.from(await (await get(`${Library}o/${list[file]}`)).arrayBuffer());
	})());
	return kept.get(file);
};
const weightOf = async files => add(await Promise.all(files.map(async file => weigh(file, await read(file)))));
const checkWeights = (name, live, next) => {
	verdict.check(`${name} triangles`, live.triangles, next.triangles);
	verdict.check(`${name} pictures MB`, live.picturesMB, next.picturesMB);
	verdict.check(`${name} download KB`, live.downloadKB, next.downloadKB);
};

const pictures = await openPictures(read);

// Every file that takes the place of another
if (ONLY !== 'game') {
	const swaps = findSwaps(...['live', 'next'].map(who => readJSON(path.join(builds[who], 'config.json'))));
	console.log(`${swaps.length} files swapped`);
	for (const [name, was, is] of swaps) {
		if (!has(is)) {
			verdict.fail(`${name}: ${is} is not in the library`);
			continue;
		}
		// nothing to compare with: players see the copy that lies with the site
		if (!has(was)) continue;
		if (/\.(glb|webp|png|jpe?g)$/.test(is)) {
			checkWeights(name, await weightOf(withBeside(was, has)), await weightOf(withBeside(is, has)));
			const looks = await pictures.pair(was, is, path.join(out, `swap-${name}.png`));
			console.log(`${name}: ${was} -> ${is} ${JSON.stringify(looks)}`);
			judgePictures(verdict, name, ...looks);
		} else {
			verdict.check(`${name} download KB`, (await read(was)).length / 1024, (await read(is)).length / 1024);
		}
	}
}

/** One of the two versions, in its game, until it has said what it found */
function play(me, turns) {
	const log = [], child = spawn('node', [path.join(root, 'tools/preview.mjs'), path.join(out, me)], {
		cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
		env: {
			...process.env, BUILD: builds[me], GATE_TURNS: turns, GATE_ME: me, MENU: '1', MODE: '當殭屍', AT: '22.66045,121.47445', ENGINE: 'three', SIZE: '640x360', WAIT: '0',
			NODRAW: '', MEMORY: '1', TIME: '2026-12-26T04:00Z', STORE: '{"quality":{"statusValue":"1"}}', PROBE: path.join(root, 'tools/promotegate-probe.js'),
			PLAY: path.join(root, 'tools/promotegate.play.js'), ...(MESHMOOR ? {MESHMOOR} : {LIBRARY: '1'})
		}
	});
	const timer = setTimeout(() => child.kill('SIGKILL'), 20 * 60000);
	child.stdout.on('data', data => log.push(data));
	child.stderr.on('data', data => log.push(data));
	return new Promise((resolve, reject) => child.on('close', () => {
		clearTimeout(timer);
		// the other one need not wait any more
		fs.writeFileSync(path.join(turns, `${me}-gone`), '');
		const text = Buffer.concat(log).toString(), told = text.split('\n').find(line => line.startsWith('GATE '));
		fs.writeFileSync(path.join(out, `${me}.log`), text);
		told ? resolve(JSON.parse(told.slice(5))) : reject(new Error(`${me}: nothing measured\n${text.slice(-2500)}`));
	}));
}

if (ONLY !== 'files') {
	const turns = fs.mkdtempSync(path.join(os.tmpdir(), 'promotegate-'));
	const live = play('live', turns);
	live.catch(() => {});
	// Both starting at once is so slow that the game takes itself for broken and falls back to the old engine
	while (!fs.readdirSync(turns).some(name => /^live-(ready|gone)$/.test(name))) await new Promise(done => setTimeout(done, 500));
	const both = {live: null, next: null};
	[both.live, both.next] = await Promise.all([live, play('next', turns)]);

	for (const [who, {engine, lost, came, failed}] of Object.entries(both)) {
		if (engine !== 'WebGPU' || lost) throw new Error(`${who}: not the game on WebGPU (${engine}, lost: ${lost})`);
		if (!came.length || failed.length) throw new Error(`${who}: the online models did not come: ${came.length}, failed ${failed.slice(0, 5)}`);
	}
	const {live: a, next: b} = both;
	for (const [what, name, frames] of [['all', 'frame ms, drawn', 'drawn'], ['script', 'frame ms, code alone', 'code']]) {
		const time = pairTimes(a.rows, b.rows, frames, what);
		console.log(`${name}: next / live in each round ${time.ratios.map(ratio => ratio.toFixed(2)).join(' ')}`);
		verdict.check(name, time.live, time.next, AllowedTime[what]);
	}
	for (const what of ['draws', 'triangles']) verdict.check(`frame ${what}`, meanOf(a.rows, what), meanOf(b.rows, what));
	for (const kind of ['textures', 'geometry', 'targets']) verdict.check(`memory ${kind} MB`, a.memory[kind], b.memory[kind], undefined, 2);

	// Who walks the streets is chosen in the code, not in the config: seen by what the game asks the library for
	const names = new Map(list ? Object.entries(list).map(([file, stored]) => [stored, file]) : []);
	const people = one => [...new Set(one.came.map(stored => names.get(decodeURIComponent(stored)) ?? decodeURIComponent(stored)))].filter(file => file.includes('/characters/') && has(file)).sort();
	const [was, is] = [people(a), people(b)];
	console.log(`files of people: ${was.length} live, ${is.length} next; only next: ${is.filter(file => !was.includes(file)).join(' ') || '-'}; only live: ${was.filter(file => !is.includes(file)).join(' ') || '-'}`);
	checkWeights('people', await weightOf(was), await weightOf(is));

	const shots = ['live', 'next'].map(who => path.join(out, who, `gate-${who}.png`));
	const looks = await pictures.shots(...shots);
	console.log(`view: ${JSON.stringify(looks)}`);
	judgeShots(verdict, ...looks);
}
await pictures.close();

const show = value => (Number.isFinite(value) ? +value.toPrecision(4) : '-');
const table = ['| | live | next | |', '|---|---|---|---|', ...verdict.rows.map(({measure, live, next, isWorse, isAgreed}) => (
	`| ${measure} | ${show(live)} | ${show(next)} | ${isAgreed ? 'accepted' : isWorse ? '**worse**' : 'ok'} |`))].join('\n');
const words = verdict.worse.length ? `**Worse than live:**\n${verdict.worse.map(text => `- ${text}`).join('\n')}` : 'Nothing is worse than live.';
const told = `${words}\n${verdict.accepted.map(text => `- ${text}\n`).join('')}\n${table}\n`;
console.log(told);
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(verdict, null, '\t'));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Against the live version\n\n${told}\n`);
if (verdict.worse.length) {
	console.log('Held on dev: make it cheaper, or let the owner agree and write it in tools/promotegate-accept.json (docs/perf-gate.md).');
	process.exitCode = 1;
}
