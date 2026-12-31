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
// NO_LINT: "lint, typecheck" runs beside it. The browser driver comes meanwhile, in a folder of its own: the build reads node_modules
const Smoke = {name: 'build, smoke', run: `${Browser} --prefix ../browser & NO_LINT=1 npm run build && wait $! && PLAYWRIGHT=$PWD/../browser/node_modules/playwright node tools/smoke.mjs`};
// Each on a machine of its own (#1104), with the build made once. Side by side on one machine they would slow each other down
const Gates = {
	perfgate: ['views', 'walk', 'online'].map(part => ({name: `perfgate ${part}`, run: `ONLY=${part} node tools/perfgate.mjs`})),
	// The live version and the new one take turns inside each of these
	'not-worse': ['files', 'game', 'enter'].map(part => ({name: `not-worse ${part}`, live: true, saves: `against-live-${part}`, run: `ONLY=${part} LIVE=live node tools/promotegate.mjs promotegate`}))
};
/** Somebody waits for a pull request; on dev the gates take longer than four shards do */
const Shards = {quick: 8, full: 4};
const shard = (count, run) => Array.from({length: count}, (_, i) => ({name: `test ${i + 1}/${count}`, run: run(`${i + 1}/${count}`)}));

/**
 * @param files the paths that changed (a renamed file under both names), null when that could not be read
 * @param isQuick a pull request to dev: the tests the change reaches and does it start; the rest waits on dev
 * @returns the jobs that run side by side, those that wait for a build, and the versions to build for them
 */
function planChecks(files, isQuick) {
	const needs = new Set(files?.length ? files.flatMap(needsOf) : Everything);
	const checks = [], gates = isQuick ? [] : Object.keys(Gates).filter(kind => needs.has(kind)).flatMap(kind => Gates[kind]);
	if (needs.has('tests')) checks.push(Lint, ...(isQuick ? shard(Shards.quick, part => `node tools/quick-tests.mjs ${part}`) : shard(Shards.full, part => `npm test -- --shard=${part}`)));
	// perfgate plays the same way in and more
	if (needs.has('start') && !gates.some(({name}) => name === 'perfgate walk')) checks.push(Smoke);
	return {checks, gates, builds: gates.some(({live}) => live) ? ['next', 'live'] : gates.length ? ['next'] : []};
}

module.exports = {Everything, needsOf, planChecks};
