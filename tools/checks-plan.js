// Which checks a change needs, by path (#1104, docs/dev-line.md). Pure: what changed in, what to run out. .github/workflows/pr-validate.yml runs
// what comes out of here (tools/checks.mjs), and its last job is red when any of it did not.
// Only what surely never reaches the game has a row. A path without one needs everything, so a new folder costs time and never a check.

/** tests: with lint and typecheck. start: tools/smoke.mjs. perfgate, not-worse: docs/perf-gate.md */
const Everything = ['tests', 'start', 'perfgate', 'not-worse'];

/** The first row that fits counts */
const Paths = [
	// Text and pictures, but a test reads these, and webpack.config.js puts that one into the build
	[/^docs\/(tuning|multiplayer)\.md$|^\.agent\/.*\.sh$/, ['tests']],
	[/^docs\/shots\/984-uncle\.jpg$/, Everything],
	[/\.md$|^(docs|shots|\.agent|\.github\/ISSUE_TEMPLATE)\/|^\.github\/FUNDING\.yml$/, []],
	[/^(src|tools)\/.*\.test\.(tsx?|mjs)$/, ['tests']],
	// The server side: deployed beside the build, not in it
	[/^functions\//, ['tests']],
	// Map data is cut by its own workflows, and the gates run on a made-up map
	[/^tools\/(map|dem|patrol)\/|^tools\/(quick-tests|jest-)[^/]*$/, ['tests']],
	[/^\.github\/workflows\/(map[^/]*|dem|docker-image|deploy|promote)\.yml$/, ['tests']],
	// The gates themselves, each with the files that it alone uses
	[/^tools\/(perfgate[^/]*|memorygate[^/]*|draw-cost\.js)$/, ['tests', 'perfgate']],
	[/^tools\/(promotegate[^/]*|entergate\.play\.js)$/, ['tests', 'not-worse']],
	[/^tools\/smoke[^/]*$/, ['tests', 'start']]
];
const needsOf = file => (Paths.find(([path]) => path.test(file)) ?? [null, Everything])[1];

const Browser = 'npm install --no-save playwright@1.63.0';
const Lint = {name: 'lint, typecheck', run: 'npm run lint && npm run typecheck'};
const Smoke = {name: 'build, smoke', run: `npm run build && ${Browser} && PLAYWRIGHT=$PWD/node_modules/playwright node tools/smoke.mjs`};
const Perfgate = {
	name: 'build, perfgate',
	run: `npm run build && ${Browser} && npx playwright install --with-deps chromium && CHROME=$(node -p "require('playwright').chromium.executablePath()") PLAYWRIGHT=$PWD/node_modules/playwright node tools/perfgate.mjs`
};
const Shards = 4;
const shard = run => Array.from({length: Shards}, (_, i) => ({name: `test ${i + 1}/${Shards}`, run: run(`${i + 1}/${Shards}`)}));

/**
 * @param files the paths that changed (a renamed file under both names), null when that could not be read
 * @param isQuick a pull request to dev: the tests the change reaches and does it start; the rest waits on dev
 * @returns the jobs that run side by side, and whether the live version is compared with
 */
function planChecks(files, isQuick) {
	const needs = new Set(files?.length ? files.flatMap(needsOf) : Everything);
	const checks = [];
	if (needs.has('tests')) checks.push(Lint, ...shard(part => (isQuick ? `node tools/quick-tests.mjs ${part}` : `npm test -- --shard=${part}`)));
	if (!isQuick && needs.has('perfgate')) checks.push(Perfgate);
	// perfgate plays the same way in and more
	else if (needs.has('start')) checks.push(Smoke);
	return {checks, notWorse: !isQuick && needs.has('not-worse')};
}

module.exports = {Everything, needsOf, planChecks};
