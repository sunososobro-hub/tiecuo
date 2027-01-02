// Which checks a pull request needs, by path (docs/dev-line.md). Pure: what changed in, what to run out. .github/workflows/pr-validate.yml runs
// what comes out of here (tools/checks.mjs), and its last job is red when any of it did not pass.
// A path without a row gets the tests and the start, so a new folder costs time and never a check.

const {isSlow} = require('./slow-tests.js');

/** tests: with lint and typecheck. start: tools/smoke.mjs and the size of the download (tools/sizegate.mjs). memory: the most a phone is asked for */
const Start = ['tests', 'start'], Memory = [...Start, 'memory'];

/** The first row that fits counts */
const Paths = [
	// Text and pictures, but a test reads these, and webpack.config.js puts that one into the build
	[/^docs\/(tuning|multiplayer)\.md$|^\.agent\/.*\.sh$/, ['tests']],
	[/^docs\/shots\/984-uncle\.jpg$/, Start],
	[/\.md$|^(docs|shots|\.agent|\.github\/ISSUE_TEMPLATE)\/|^\.github\/FUNDING\.yml$/, []],
	[/^(src|tools)\/.*\.test\.(tsx?|mjs)$/, ['tests']],
	// Types of partmoor: nothing of it is built, typecheck reads it
	[/^src\/app\/world\/people\/partmoor\.d\.ts$/, ['tests']],
	// The server side: deployed beside the build, not in it
	[/^functions\//, ['tests']],
	// Map data is cut by its own workflows; what compares the live site day by day holds no pull request
	[/^tools\/(map|dem|patrol)\/|^tools\/(jest-|slow-tests|promotegate|entergate)[^/]*$/, ['tests']],
	[/^\.github\/workflows\/(?!pr-validate\.yml$)/, ['tests']],
	// Models, textures and the code that draws: what a phone keeps in memory can grow. What measures it too
	[/^(partmoor|mapmoor|src\/resources|src\/app\/(three|terrain|objects)|src\/lib\/tile-processing)\//, Memory],
	[/^src\/app\/world\/(?!(infection|guess|story|play|duel|weather)\/)/, Memory],
	[/^src\/(app\/(partmoor\w+|device)|lib\/mapmoor)\.ts$|^tools\/(perfgate|memorygate|memory-probe|preview)[^/]*$/, Memory]
];
const needsOf = file => Paths.find(([path]) => path.test(file))?.[1] ?? Start;
/** Where the slow tests look: the map and its tiles, houses and the way through them. Elsewhere they wait for the daily run of all */
const SlowPaths = /^(mapmoor|src\/lib\/(core|math|earthworks|tile-processing)|src\/app\/(controls|world\/(interiors|worker|fittings|landmarks|train|infection\/wallWalk)))\/|^src\/lib\/mapmoor\.ts$|^(jest\.config\.ts|package-lock\.json|tools\/(jest-|slow-tests)[^/]*)$/;
const isSlowPath = file => (SlowPaths.test(file) && !/\.test\.ts$/.test(file)) || isSlow(file);

const Browser = 'npm install --no-save playwright@1.63.0';
const Lint = '(npm run lint && npm run typecheck)';
const Tests = {name: 'lint, typecheck', run: Lint};
const Fast = {name: 'tests', run: 'TESTS=fast npm test -- --maxWorkers=100%'};
const Shards = 4;
const SlowTests = Array.from({length: Shards}, (_, i) => ({name: `slow tests ${i + 1}/${Shards}`, run: `TESTS=slow npm test -- --maxWorkers=100% --shard=${i + 1}/${Shards}`}));
// Few machines for many pull requests (#1466): what fits side by side on one runs there. NO_LINT: the lint runs beside the build and the start.
// The browser driver lies in a folder of its own, as the build reads node_modules
const Smoke = {name: 'lint, typecheck, build, smoke', run: [
	`${Browser} --prefix ../browser & browser=$!`, `${Lint} & lint=$!`, 'NO_LINT=1 npm run build', 'wait $browser',
	'PLAYWRIGHT=$PWD/../browser/node_modules/playwright node tools/smoke.mjs', 'node tools/sizegate.mjs', 'wait $lint'
].join('\n')};
const PhoneMemory = {name: 'phone memory', run: [
	'NO_LINT=1 npm run build', Browser, 'npx playwright install --with-deps chromium',
	'CHROME=$(node -p "require(\'playwright\').chromium.executablePath()") PLAYWRIGHT=$PWD/node_modules/playwright ONLY=online node tools/perfgate.mjs'
].join('\n')};

/**
 * @param files the paths that changed (a renamed file under both names), null when that could not be read
 * @returns the jobs that run side by side
 */
function planChecks(files) {
	const needs = new Set(files?.length ? files.flatMap(needsOf) : Memory), slow = !files?.length || files.some(isSlowPath);
	return [
		...(needs.has('tests') ? [needs.has('start') ? Smoke : Tests, Fast] : []), ...(slow ? SlowTests : []),
		...(needs.has('memory') ? [PhoneMemory] : [])
	];
}

module.exports = {needsOf, planChecks};
