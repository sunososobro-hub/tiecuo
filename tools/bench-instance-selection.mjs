// Run from the repository: node tools/bench-instance-selection.mjs <base-commit>
// CPU microbenchmark, not game FPS: deterministic 100k local-map instances, no renderer.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import ts from 'typescript';

const base = process.argv[2];
if (!base) throw new Error('Pass a base commit (e.g. HEAD^)');

async function load(file, revision) {
	const path = 'src/app/three/' + file + '.ts';
	const code = revision ? execFileSync('git', ['show', revision + ':' + path], {encoding: 'utf8'}) : readFileSync(path, 'utf8');
	const js = ts.transpileModule(code, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020}}).outputText;
	return (await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))).default;
}

const [oldSort, newSort, oldThin, newThin] = await Promise.all([
	load('sortViews', base), load('sortViews'), load('thinOut', base), load('thinOut')
]);
let seed = 285;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const total = 100000;
function fixture(stride) {
	const all = new Float32Array(total * stride);
	for (let i = 0; i < all.length; i += stride) {
		all[i] = (random() - 0.5) * 1800;
		all[i + 1] = random() * 90;
		all[i + 2] = (random() - 0.5) * 1800;
		all[i + 3] = random() * 2;
		for (let k = 4; k < stride; k++) all[i + k] = random() * 2 - 1;
	}
	return all;
}
const all = fixture(5), stretched = fixture(9);
let mapCalls = 0;
const viewer = {
	eye: {x: 12, y: 8, z: -32},
	planes: [[0.8, 0, -0.6, 0], [-0.8, 0, -0.6, 0], [0, 0.8, -0.6, 0], [0, -0.8, -0.6, 0]],
	smallest: 0.0007, step: 3, turn: 0.03, texels: [0.4, 1.1, 4],
	getMaps(x, y, z, r) {
		++mapCalls;
		const a = 0.8 * x + 0.6 * z, b = 0.3 * x - 0.4 * y - 0.7 * z;
		return [100, 300, 900].reduce((mask, half, k) => mask | (Math.abs(a) < half + r && Math.abs(b) < half + r ? 2 << k : 0), 0);
	}
};

function compare(label, before, after, stride) {
	mapCalls = 0; const a = before(), beforeCalls = mapCalls;
	mapCalls = 0; const b = after(), afterCalls = mapCalls;
	assert.deepEqual(a, b);
	for (let i = 0; i < 8; i++) { before(); after(); }
	const runs = [[], []], funcs = [before, after];
	for (let i = 0; i < 25; i++) {
		for (const j of (i % 2 ? [1, 0] : [0, 1])) {
			const start = performance.now();
			funcs[j]();
			runs[j].push(performance.now() - start);
		}
	}
	const [oldMs, newMs] = runs.map(run => run.sort((x, y) => x - y)[12]);
	console.log({label, input: total, output: a.instances.length / stride, beforeMs: +oldMs.toFixed(2),
		afterMs: +newMs.toFixed(2), reduction: (100 * (1 - newMs / oldMs)).toFixed(1) + '%', beforeCalls, afterCalls, identical: true});
}

const shape = {stride: 5, radius: 0.9, reach: 1.2, isStretched: false};
const wire = {stride: 9, radius: 0.4, reach: 1.2, isStretched: true}, wireView = {...viewer, smallest: 0};
compare('WebGPU', () => oldSort(all, shape, viewer), () => newSort(all, shape, viewer), 5);
compare('WebGPU stretched', () => oldSort(stretched, wire, wireView), () => newSort(stretched, wire, wireView), 9);
compare('WebGL2', () => oldThin(all, 5, 0.9, viewer.eye, 0.0007, [50, 200, 800]), () => newThin(all, 5, 0.9, viewer.eye, 0.0007, [50, 200, 800]), 5);
compare('WebGL2 unfiltered', () => oldThin(all, 5, 0.9, viewer.eye, 0, []), () => newThin(all, 5, 0.9, viewer.eye, 0, []), 5);
