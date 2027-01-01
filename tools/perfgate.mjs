// The performance gate (issue #744): draws, triangles and shader programs of fixed views, the size of what is downloaded, and what the game
// asks memory for on a phone (issue #786), against tools/perfgate-base.json.
//   npm run build && node tools/perfgate.mjs [--update]     Needs playwright and Chrome (PLAYWRIGHT=, CHROME= as for preview.mjs). No graphics card: nothing is drawn, only counted.
// PARTMOOR=<checkout> PARTMOOR_SHA=<commit> measures that release of partmoor instead of the bundled copy (partmoor's workflow "perf").
// PERFGATE_EXTRA=500 adds so many draws to each frame, PERFGATE_LEAK=2 leaves so many megabytes behind in each lap, to see it turn red.
// PERFGATE_HITCH=64 writes so many KB more in every frame and builds a program inside one, to see the stutter counts turn red.
// BUILD=<folder> measures another build. ONLY=views (with the ground and the download), walk or online measures that part alone, ONLY=memory the
// last two (not with --update).
// --update writes the base; take the numbers of CI and say in the PR why they went up.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {Allowed, compare, findGrowth, findOverCap, Parts, pickParts} = createRequire(import.meta.url)('./perfgate-compare.js');
const root = fileURLToPath(new URL('..', import.meta.url));
const baseFile = path.join(root, 'tools/perfgate-base.json');
const views = ['street=24.912878,121.143494,14,0,45', 'air=24.912380,121.144043,24,60,130', 'far=24.912131,121.144318,22,45,1500'];
const extra = +(process.env.PERFGATE_EXTRA || 0);
const parts = pickParts(process.env.ONLY);

if (process.env.ONLY && process.argv.includes('--update')) throw new Error('--update needs all of it');

const preview = (env, asked = []) => execFileSync('node', [path.join(root, 'tools/preview.mjs'), fs.mkdtempSync(path.join(os.tmpdir(), 'perfgate-')), ...asked], {
	cwd: root, encoding: 'utf8', maxBuffer: 1e8, timeout: 900000,
	env: {...process.env, MESHMOOR: '', LIBRARY: '', NODRAW: '1', PROBE: path.join(root, 'tools/perfgate-probe.js'), TIME: '2026-12-26T04:00Z', ...env}
});

const now = {};
const expected = process.env.PARTMOOR ? process.env.PARTMOOR_SHA : 'local';

if (parts.includes('views')) {
	const out = preview({
		WAIT: '1000', EVAL: `window.perfExtra=${extra};perfSettle()`, SIZE: '1000x600',
		// the highest picture quality, so that a slow machine does not draw less
		STORE: '{"quality":{"statusValue":"0"}}'
	}, views);

	for (const view of views.map(v => v.split('=')[0])) {
		const line = out.split('\n').find(l => l.startsWith(`${view} PERF `));
		if (!line) throw new Error(`${view}: nothing measured\n${out.slice(-3000)}`);
		const {draws, triangles, programs, stable, partmoor} = JSON.parse(line.slice(view.length + 6));
		if (partmoor !== expected) throw new Error(`${view}: the game ran partmoor ${partmoor}, not ${expected}: the release does not load`);
		if (!stable) console.log(`${view}: still changing when time ran out`);
		now[view] = {draws, triangles, programs};
	}

	// The ground on WebGPU, as phones draw it: far tiles have a simpler one there (issue #948), which WebGL2 has not
	const told = preview({
		ENGINE: 'three', PROBE: path.join(root, 'tools/draw-cost.js'), PHONE: '1', SIZE: '932x381', WAIT: '20000', QUERY: 'fps',
		// a town on a hillside: where the land is flat roads are not cut into it
		RIDGE: '24.9137,121.1457',
		EVAL: 'groundCost()', STORE: '{"quality":{"statusValue":"0"}}'
	}, ['ground=24.912131,121.144318,8,45,900']).split('\n').find(l => l.startsWith('ground GROUND '));
	if (!told) throw new Error('ground: nothing measured');
	const {stable, webgpu, ...ground} = JSON.parse(told.slice(14));
	if (!webgpu) throw new Error('ground: not drawn on WebGPU');
	if (!stable) console.log('ground: still changing when time ran out');
	now.ground = ground;

	const files = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]);
	const zipped = list => Math.round(list.reduce((sum, f) => sum + zlib.gzipSync(fs.readFileSync(f)).length, 0) / 1024);
	const build = files(process.env.BUILD || path.join(root, 'build'));
	const isCode = f => /\.(js|css|html|wasm)$/.test(f);
	const pieces = files(path.join(root, 'partmoor')).filter(f => f.endsWith('.js'));
	now.download = {
		codeKB: zipped(build.filter(isCode)),
		assetsKB: Math.round(build.filter(f => !isCode(f)).reduce((sum, f) => sum + fs.statSync(f).size, 0) / 1024),
		// the parts the game loads, gzipped: from the release when one is measured
		partmoorKB: zipped(process.env.PARTMOOR ? pieces.map(f => {
			// loader.js is not built: it lies at the root of partmoor
			const built = path.join(process.env.PARTMOOR, 'dist', path.basename(f));
			const root = path.join(process.env.PARTMOOR, path.basename(f));
			// what is bundled with the game and no part of its own (underwater/base) stays the game's file
			return [built, root, f].find(file => fs.existsSync(file));
		}) : pieces)
	};
}

// The game of the home page as a phone plays it, on WebGPU as there: standing, then to and fro over the same ground (issue #786)
const playPhone = (script, env = {}) => {
	const played = preview({
		MENU: '1', MODE: '當殭屍', AT: '22.66045,121.47445', PHONE: '1', SIZE: '932x381', DPR: '2.6', ENGINE: 'three', MEMORY: '1', WAIT: '0',
		PLAY: path.join(root, 'tools', script), STORE: '{"quality":{"statusValue":"3"}}', ...env
	});
	const told = played.split('\n').find(l => l.startsWith('MEMORY '));
	if (!told) throw new Error(`memory: nothing measured (${script})\n${played.slice(-3000)}`);
	console.log(told);
	console.log(played.split('\n').filter(l => l.startsWith('TOP ')).join('\n'));
	const memory = JSON.parse(told.slice(7));
	if (memory.engine !== 'WebGPU' || memory.lost) throw new Error(`memory: not the game on WebGPU: ${told}`);
	if (memory.partmoor !== expected) throw new Error(`memory: the game ran partmoor ${memory.partmoor}, not ${expected}: the release does not load`);
	return memory;
};
let memory, online;
if (parts.includes('walk')) {
	memory = playPhone('memorygate.play.js');
	if (!memory.walks) throw new Error('memory: the game did not get to the infected on foot');
	const most = kind => Math.max(...[memory.stand, ...memory.laps].map(one => one[kind]));
	now.memory = {texturesMB: most('textures'), geometryMB: most('geometry'), targetsMB: most('targets')};
	// Stutters (issue #901): counts, per frame where the number of frames depends on the machine
	const {standing, walking} = memory;
	if (!standing?.frames || !walking?.frames) throw new Error('memory: the stutter counts were not taken');
	now.hitch = {
		pipelinesInFrame: standing.pipelines + walking.pipelines,
		standKBPerFrame: Math.round(standing.bytes / standing.frames / 1024),
		skinSheetsInPlay: memory.skinSheets
	};
	// Told only: how much a walking frame writes grows as the machine gets slower, so these differ by more than a tenth from run to run
	console.log(`walking: ${Math.round(walking.bytes / walking.frames / 1024)} KB a frame, ${Math.round(walking.mostBytes / 1024)} KB in the fullest`);
}
// The same with the models and textures of the live site, with people and houses at fixed places (issues #883, #1067): held to the most only, not to the
// base, as the library changes without this repository
if (parts.includes('online')) {
	online = playPhone('memorygate-online.play.js', {LIBRARY: '1', ...(process.env.MESHMOOR ? {MESHMOOR: process.env.MESHMOOR} : {})});
	// Nothing from the library, or a file of it missing, would measure the bundled copies and pass
	if (!online.came || online.failed.length || !online.visits) throw new Error(`memory: the online models were not measured: ${JSON.stringify(online)}`);
}

console.log(JSON.stringify(now, null, '\t'));
if (process.argv.includes('--update')) {
	fs.writeFileSync(baseFile, JSON.stringify(now, null, '\t') + '\n');
} else {
	const base = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
	const worse = compare(Object.fromEntries(parts.flatMap(part => Parts[part]).map(name => [name, base[name]])), now);
	if (memory) {
		const bundled = [memory.stand, ...memory.laps].reduce((a, b) => a.textures + a.geometry + a.targets > b.textures + b.geometry + b.targets ? a : b);
		worse.push(...[findGrowth(memory.laps), findOverCap('bundled', bundled)].filter(Boolean));
	}
	if (online) worse.push(...[findOverCap('online', online.most)].filter(Boolean));
	if (worse.length) {
		console.log(`\nToo much (more than ${Allowed * 100}% over tools/perfgate-base.json, growing, or over the most memory):\n  ${worse.join('\n  ')}\nMake it cheaper, or raise the base (node tools/perfgate.mjs --update) and say why in the PR.`);
		process.exit(1);
	}
	console.log(`\nWithin ${Allowed * 100}% of the base.`);
}
