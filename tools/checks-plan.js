// Which checks a change needs, by path (#1104, docs/dev-line.md). Pure: what changed in, what to run out. .github/workflows/pr-validate.yml runs
// what comes out of here (tools/checks.mjs), and its last job is red when any of it did not.
// Only what surely never reaches the game has a row. A path without one needs everything, so a new folder costs time and never a check.

/** tests: with lint and typecheck. start: tools/smoke.mjs and the size of the download (tools/sizegate.mjs). perfgate, not-worse: docs/perf-gate.md */
const Everything = ['tests', 'start', 'perfgate', 'not-worse'];
/** The interface alone (#1228): no gate of the 3D game, so it can go straight to main. ui: its full tests run in more shards */
const Ui = ['tests', 'start', 'ui'];
/** The interface on the way from the home page into the game: the wait is still compared with the live version */
const UiEnter = [...Ui, 'enter'];
/** In src/app/ui, but the game or the systems import these: not the interface alone. quickTests.test.ts keeps this list true */
const SharedUi = [
	'infection/Curtain.ts', 'infection/IslandMap.ts', 'UIActions.ts', 'UISystemState.ts', 'RenderGraphSnapshot.ts', 'state/atoms.ts', 'state/utils.ts',
	'components/screens/Menu/reservedArt.ts'
].map(file => `src/app/ui/${file}`);
/** Only seen once somebody opens them in the game (quickTests.test.ts: nothing on the way in imports them). The rest of the interface is on the way in */
const InGame = /^src\/app\/ui\/components\/(InfoModalPanel|RecordsModalPanel|SavedPlacesModalPanel|DebugPanel|DebugInfo|DataTimestamp|TimePanel|RenderGraphViewer)\//;
/** Shared parts that draw the interface alone (quickTests.test.ts: only src/app/ui calls them). All are on the home page or mounted on the way in */
const UiParts = ['modelist', 'homepage', 'menu', 'titlesign'];
const UiCopies = /^partmoor\/((modelist|homepage)\/|(menu|titlesign)\.js$)/;
const Release = 'src/app/partmoorRelease.ts', Local = 'src/app/partmoorLocal.ts';

/** The first row that fits counts */
const Paths = [
	// Text and pictures, but a test reads these, and webpack.config.js puts that one into the build
	[/^docs\/(tuning|multiplayer)\.md$|^\.agent\/.*\.sh$/, ['tests']],
	[/^docs\/shots\/984-uncle\.jpg$/, Everything],
	[/\.md$|^(docs|shots|\.agent|\.github\/ISSUE_TEMPLATE)\/|^\.github\/FUNDING\.yml$/, []],
	[/^(src|tools)\/.*\.test\.(tsx?|mjs)$/, ['tests']],
	// Types of partmoor: nothing of it is built, typecheck reads it
	[/^src\/app\/world\/people\/partmoor\.d\.ts$/, ['tests']],
	// The server side: deployed beside the build, not in it
	[/^functions\//, ['tests']],
	// Map data is cut by its own workflows, and the gates run on a made-up map
	[/^tools\/(map|dem|patrol)\/|^tools\/(quick-tests|jest-|held|unblock)[^/]*$/, ['tests']],
	[/^\.github\/workflows\/(map[^/]*|dem|docker-image|deploy|promote)\.yml$/, ['tests']],
	// The gates themselves, each with the files that it alone uses
	[/^tools\/(perfgate[^/]*|memorygate[^/]*|draw-cost\.js)$/, ['tests', 'perfgate']],
	[/^tools\/(promotegate[^/]*|entergate\.play\.js)$/, ['tests', 'not-worse']],
	[/^tools\/smoke[^/]*$/, ['tests', 'start']],
	[/^tools\/(sizegate\.mjs|download-size\.js)$/, ['tests', 'start', 'perfgate']]
];
function needsOf(file) {
	const row = Paths.find(([path]) => path.test(file));
	if (row) return row[1];
	if (SharedUi.includes(file)) return Everything;
	if (InGame.test(file)) return Ui;
	return file.startsWith('src/app/ui/') || UiCopies.test(file) ? UiEnter : Everything;
}

/**
 * The files of a change of partmoor's version that count as interface: none when anything else than interface parts changes with it, or when
 * that cannot be told.
 * @param files the paths that changed
 * @param linesOf the lines of a file that were added or removed
 * @param differs the parts the game loads that are not the same in the two pinned releases, null when not known
 */
function uiBumpFiles(files, linesOf, differs) {
	const bump = files.filter(file => file === Release || file === Local || file.startsWith('partmoor/'));
	if (!bump.includes(Release) && !bump.includes(Local)) return [];
	const onlyPin = !bump.includes(Release) || (linesOf(Release).every(line => /^export const Pin = '[0-9a-f]{40}';$/.test(line)) &&
		Array.isArray(differs) && differs.every(part => UiParts.includes(part)));
	const onlyUiImports = !bump.includes(Local) ||
		linesOf(Local).every(line => UiParts.some(part => new RegExp(`^import '\\.\\./\\.\\./partmoor/(${part}/)?${part}\\.js';$`).test(line)));
	// VERSION files only say where a copy came from
	const onlyUiCopies = bump.filter(file => file.startsWith('partmoor/')).every(file => UiCopies.test(file) || /[/.]VERSION$/.test(file));
	return onlyPin && onlyUiImports && onlyUiCopies ? bump : [];
}

const Browser = 'npm install --no-save playwright@1.63.0';
const Lint = {name: 'lint, typecheck', run: 'npm run lint && npm run typecheck'};
// NO_LINT: "lint, typecheck" runs beside it. The browser driver comes meanwhile, in a folder of its own: the build reads node_modules
// sizegate: what the build alone tells is told before the merge, not once it holds up dev (#1268)
const Smoke = {name: 'build, smoke', run: `${Browser} --prefix ../browser & NO_LINT=1 npm run build && wait $! && PLAYWRIGHT=$PWD/../browser/node_modules/playwright node tools/smoke.mjs && node tools/sizegate.mjs`};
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
 * @param asUi files that uiBumpFiles let through
 * @returns the jobs that run side by side, those that wait for a build, and the versions to build for them
 */
function planChecks(files, isQuick, asUi = []) {
	const needs = new Set(files?.length ? files.flatMap(file => (asUi.includes(file) ? UiEnter : needsOf(file))) : Everything);
	// enter: that one part of not-worse
	const isPicked = (kind, name) => needs.has(kind) || (needs.has('enter') && name === 'not-worse enter');
	const checks = [], gates = isQuick ? [] : Object.entries(Gates).flatMap(([kind, jobs]) => jobs.filter(({name}) => isPicked(kind, name)));
	// The interface alone goes straight to main with somebody waiting
	const count = needs.has('ui') && !needs.has('perfgate') && !needs.has('not-worse') ? Shards.quick : Shards.full;
	if (needs.has('tests')) checks.push(Lint, ...(isQuick ? shard(Shards.quick, part => `node tools/quick-tests.mjs ${part}`) : shard(count, part => `npm test -- --shard=${part}`)));
	// perfgate plays the same way in and more
	if (needs.has('start') && !gates.some(({name}) => name === 'perfgate walk')) checks.push(Smoke);
	return {checks, gates, builds: gates.some(({live}) => live) ? ['next', 'live'] : gates.length ? ['next'] : []};
}

module.exports = {Gates, Everything, Ui, UiEnter, SharedUi, InGame, UiParts, needsOf, planChecks, uiBumpFiles};
