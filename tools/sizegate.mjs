// The size of the download, asked of a pull request before it is merged (#1268): the limit of tools/perfgate-base.json, as "perfgate views" on dev.
//   npm run build && node tools/sizegate.mjs     In a checkout of the merge commit GitHub makes. BEFORE=<folder> is a build of dev without the pull request
// Only when something is over, dev without the pull request is built too: what was over before it does not hold it.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {baseOf, readPullRequest} from './read-changes.mjs';

const require = createRequire(import.meta.url), {measureDownload} = require('./download-size.js'), {Allowed, compare, judgeDownload} = require('./perfgate-compare.js');
const root = fileURLToPath(new URL('..', import.meta.url));
const {download: limits} = JSON.parse(fs.readFileSync(path.join(root, 'tools/perfgate-base.json'), 'utf8'));
const next = measureDownload(root, path.join(root, 'build'));
console.log(`Download: ${Object.entries(next).map(([name, kb]) => `${name} ${kb} (at most ${Math.floor(limits[name] * (1 + Allowed))})`).join(', ')}`);

/** Sizes of the base of the pull request */
function measureBefore() {
	if (process.env.BEFORE) return measureDownload(root, path.resolve(process.env.BEFORE));
	const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sizegate-')), 'before');
	const run = (file, asked, cwd) => execFileSync(file, asked, {cwd, stdio: ['ignore', 'ignore', 'inherit'], env: {...process.env, NO_LINT: '1'}});
	// the checkout of CI has one commit alone: this brings the base
	readPullRequest();
	run('git', ['worktree', 'add', '--detach', dir, baseOf(true)], root);
	try {
		run('npm', ['ci'], dir);
		run('npm', ['run', 'build'], dir);
		return measureDownload(dir, path.join(dir, 'build'));
	} finally {
		run('git', ['worktree', 'remove', '--force', dir], root);
	}
}

if (compare({download: limits}, {download: next}).length) {
	let before = null;
	try {
		before = measureBefore();
	} catch (e) {
		// without it nobody else can be blamed
		console.log(`dev without this pull request cannot be measured: ${e.message}`);
	}
	const {worse, known} = judgeDownload(limits, next, before ?? {});
	if (known.length) console.log(`Over before this pull request too, so not held for it:\n  ${known.join('\n  ')}`);
	if (worse.length) {
		console.log(`Too much (more than ${Allowed * 100}% over tools/perfgate-base.json):\n  ${worse.join('\n  ')}\nLoad it only when it is needed, or make it smaller (docs/perf-gate.md). dev would be red with this.`);
		process.exit(1);
	}
}
