// The performance gate (issue #744): draws, triangles and shader programs of fixed views, and the size of what is downloaded, against tools/perfgate-base.json.
//   npm run build && node tools/perfgate.mjs [--update]     Needs playwright and Chrome (PLAYWRIGHT=, CHROME= as for preview.mjs). No graphics card: nothing is drawn, only counted.
// PARTMOOR=<checkout> PARTMOOR_SHA=<commit> measures that release of partmoor instead of the bundled copy (partmoor's workflow "perf").
// PERFGATE_EXTRA=500 adds so many draws to each frame, to see it turn red.
// --update writes the base; take the numbers of CI and say in the PR why they went up.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {compare, Allowed} = createRequire(import.meta.url)('./perfgate-compare.js');
const root = fileURLToPath(new URL('..', import.meta.url));
const baseFile = path.join(root, 'tools/perfgate-base.json');
const views = ['street=24.912878,121.143494,14,0,45', 'air=24.912380,121.144043,24,60,130', 'far=24.912131,121.144318,22,45,1500'];
const extra = +(process.env.PERFGATE_EXTRA || 0);

const out = execFileSync('node', [path.join(root, 'tools/preview.mjs'), fs.mkdtempSync(path.join(os.tmpdir(), 'perfgate-')), ...views], {
	cwd: root, encoding: 'utf8', maxBuffer: 1e8, timeout: 900000,
	env: {
		...process.env, NODRAW: '1', PROBE: path.join(root, 'tools/perfgate-probe.js'), WAIT: '1000',
		EVAL: `window.perfExtra=${extra};perfSettle()`, TIME: '2026-12-26T04:00Z', SIZE: '1000x600',
		// the highest picture quality, so that a slow machine does not draw less
		STORE: '{"quality":{"statusValue":"0"}}'
	}
});

const now = {};
const expected = process.env.PARTMOOR ? process.env.PARTMOOR_SHA : 'local';
for (const view of views.map(v => v.split('=')[0])) {
	const line = out.split('\n').find(l => l.startsWith(`${view} PERF `));
	if (!line) throw new Error(`${view}: nothing measured\n${out.slice(-3000)}`);
	const {draws, triangles, programs, stable, partmoor} = JSON.parse(line.slice(view.length + 6));
	if (partmoor !== expected) throw new Error(`${view}: the game ran partmoor ${partmoor}, not ${expected}: the release does not load`);
	if (!stable) console.log(`${view}: still changing when time ran out`);
	now[view] = {draws, triangles, programs};
}

const files = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const zipped = list => Math.round(list.reduce((sum, f) => sum + zlib.gzipSync(fs.readFileSync(f)).length, 0) / 1024);
const build = files(path.join(root, 'build'));
const isCode = f => /\.(js|css|html|wasm)$/.test(f);
const parts = files(path.join(root, 'partmoor')).filter(f => f.endsWith('.js'));
now.download = {
	codeKB: zipped(build.filter(isCode)),
	assetsKB: Math.round(build.filter(f => !isCode(f)).reduce((sum, f) => sum + fs.statSync(f).size, 0) / 1024),
	// the parts the game loads, gzipped: from the release when one is measured
	partmoorKB: zipped(process.env.PARTMOOR ? parts.map(f => {
		// loader.js is not built: it lies at the root of partmoor
		const built = path.join(process.env.PARTMOOR, 'dist', path.basename(f));
		return fs.existsSync(built) ? built : path.join(process.env.PARTMOOR, path.basename(f));
	}) : parts)
};

console.log(JSON.stringify(now, null, '\t'));
if (process.argv.includes('--update')) {
	fs.writeFileSync(baseFile, JSON.stringify(now, null, '\t') + '\n');
} else {
	const worse = compare(JSON.parse(fs.readFileSync(baseFile, 'utf8')), now);
	if (worse.length) {
		console.log(`\nMore than ${Allowed * 100}% over tools/perfgate-base.json:\n  ${worse.join('\n  ')}\nMake it cheaper, or raise the base (node tools/perfgate.mjs --update) and say why in the PR.`);
		process.exit(1);
	}
	console.log(`\nWithin ${Allowed * 100}% of the base.`);
}
