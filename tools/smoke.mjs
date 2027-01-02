// Does the build start (#1104): the home page loads, "當殭屍" gets into the street on WebGPU, and nothing goes wrong on the way.
//   npm run build && node tools/smoke.mjs     Needs playwright and Chrome as preview.mjs does. No triangles drawn, bundled models, made-up map: half a minute
// How it looks, how fast it is and what it costs is compared once a day (docs/perf-gate.md). SMOKE_BREAK='code' runs in the page first, to see it turn red.
// PARTMOOR=<checkout> PARTMOOR_SHA=<commit> starts it with that release of partmoor (partmoor's workflow "perf", before it goes live).
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** A build that starts is through in half a minute; a broken one waits for a button that never comes */
const MostMs = 150000;
const root = fileURLToPath(new URL('..', import.meta.url)), tool = name => path.join(root, 'tools', name);
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-')), probe = path.join(out, 'probe.js');
fs.writeFileSync(probe, `${fs.readFileSync(tool('smoke-probe.js'), 'utf8')}\n${process.env.SMOKE_BREAK ?? ''}`);
const env = {
	...process.env, MENU: '1', MODE: '當殭屍', AT: '22.66045,121.47445', ENGINE: 'three', PHONE: '1', SIZE: '844x390', NODRAW: '1',
	TIME: '2026-12-26T04:00Z', PROBE: probe, ENTER: tool('smoke.play.js'),
	// nobody looks at a picture of the home page here, and drawing it without a graphics card takes seven seconds (#1104)
	NO_SHOTS: '1'
};
for (const name of ['LIBRARY', 'MESHMOOR', 'PLAY']) delete env[name];
const {stdout, stderr} = spawnSync('node', [tool('preview.mjs'), out], {cwd: root, env, encoding: 'utf8', maxBuffer: 1e8, timeout: MostMs, killSignal: 'SIGKILL'});
const line = stdout.split('\n').find(text => text.startsWith('SMOKE '));
if (!line) throw new Error(`The home page did not load, or the game took more than ${MostMs / 1000} seconds\n${(stdout + stderr).slice(-3000)}`);
const {isIn, engine, stopped, errors, partmoor} = JSON.parse(line.slice(6));
// The library is out of reach here on purpose
const wrong = errors.filter(text => !/model library/i.test(text));
if (!isIn) wrong.unshift('did not get from the home page into the street');
if (stopped) wrong.unshift('the game stopped itself (start-stop)');
if (engine !== 'WebGPU') wrong.unshift('not drawn on WebGPU');
if (process.env.PARTMOOR && partmoor !== process.env.PARTMOOR_SHA) wrong.unshift(`ran partmoor ${partmoor}, not ${process.env.PARTMOOR_SHA}: the release does not load`);
if (wrong.length) {
	console.log(`The build does not start as it should:\n  ${wrong.join('\n  ')}\n\n${(stdout + stderr).slice(-3000)}`);
	process.exit(1);
}
console.log('Home page, into the street, no errors.');
