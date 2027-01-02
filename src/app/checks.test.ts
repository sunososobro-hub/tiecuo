// Which checks a pull request runs, and how the shards are dealt out (#1104, docs/dev-line.md)
import * as fs from 'fs';
import * as path from 'path';

const {needsOf, planChecks}: {
	needsOf(file: string): string[];
	planChecks(files: string[] | null): {name: string; run: string}[];
} = require('../../tools/checks-plan.js');
const {deal}: {deal(files: string[], shardCount: number): string[][]} = require('../../tools/jest-sequencer.js');
const {Slow: SlowFiles}: {Slow: Record<string, number>} = require('../../tools/slow-tests.js');

const findTests = (folder: string): string[] => fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
	const file = `${folder}/${entry.name}`;

	return entry.isDirectory() ? findTests(file) : /\.test\.tsx?$/.test(entry.name) ? [file] : [];
});
const tests = findTests('src');
const namesOf = (files: string[] | null): string[] => planChecks(files).map(({name}) => name);
const Tests = ['lint, typecheck', 'tests'];
const Start = ['lint, typecheck, build, smoke', 'tests'];
const Slow = [1, 2, 3, 4].map(i => `slow tests ${i}/4`);
const Memory = 'phone memory';

test('models, textures and the code that draws are also held to the most memory of a phone', () => {
	for (const files of [
		['src/app/three/sky.ts'], ['src/app/world/people/cast.ts'], ['src/resources/config.json'], ['src/resources/models/bench.glb'], ['src/app/partmoorRelease.ts'],
		['partmoor/people.js'], ['tools/perfgate-compare.js'], ['README.md', 'functions/api/ev.js', 'src/app/three/sky.ts']
	]) {
		expect([files, namesOf(files)]).toEqual([files, [...Start, Memory]]);
	}
});

test('the slow tests run where they look, when one of them changes, and when nothing is known', () => {
	for (const files of [null, [], ['mapmoor/VERSION'], ['src/app/world/interiors/stairs.ts'], ['src/lib/tile-processing/a.ts']]) {
		expect([files, namesOf(files)]).toEqual([files, [...Start, ...Slow, Memory]]);
	}

	expect(namesOf(['src/app/controls/walk.ts'])).toEqual([...Start, ...Slow]);
	expect(namesOf(['src/app/world/interiors/towers.test.ts'])).toEqual([...Tests, ...Slow]);
	expect(namesOf(['src/app/world/interiors/other.test.ts'])).toEqual(Tests);
	expect(namesOf(['package-lock.json'])).toEqual([...Start, ...Slow]);
});

test('the rest of the game, and what is not known, is tested, built and started', () => {
	for (const file of [
		'src/lib/game/leap.ts', 'src/app/ui/components/screens/Menu/Menu.tsx', 'src/app/world/infection/Leap.ts', 'webpack.config.js', 'something/new.xyz',
		'.github/workflows/pr-validate.yml', 'tools/checks-plan.js', 'tools/smoke.play.js', 'tools/sizegate.mjs'
	]) {
		expect([file, namesOf([file, 'README.md'])]).toEqual([file, Start]);
	}

	expect(planChecks(['src/lib/a.ts'])[0].run).toMatch(/wait \$lint\n.* node tools\/smoke\.mjs\nnode tools\/sizegate\.mjs$/);
});

test('what surely does not reach the game runs only what it can break', () => {
	for (const file of ['docs/map-rules.md', 'shots/debug.jpg', '.agent/routine.md']) expect([file, namesOf([file])]).toEqual([file, []]);

	for (const file of [
		'docs/tuning.md', '.agent/foreman.sh', 'src/lib/a.test.ts', 'functions/api/ev.js', 'tools/map/upload.py', '.github/workflows/map-island.yml', '.github/workflows/deploy.yml',
		'tools/promotegate.mjs'
	]) {
		expect([file, namesOf([file])]).toEqual([file, Tests]);
	}
});

test('every test runs at least once a day', () => {
	expect(fs.readFileSync('.github/workflows/daily.yml', 'utf8')).toMatch(/- run: npm test\b(?!.*(TESTS|shard))/);
});

test('the rollback goes before a deploy, running or waiting', () => {
	// the same queue as deploy.yml has on main
	expect(fs.readFileSync('.github/workflows/deploy.yml', 'utf8')).toContain('group: deploy-${{ github.ref }}');
	expect(fs.readFileSync('.github/workflows/rollback.yml', 'utf8')).toMatch(/group: deploy-refs\/heads\/main\n\s+cancel-in-progress: true/);
});

const findFiles = (folder: string): string[] => fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => (
	entry.isDirectory() ? findFiles(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]
));
/** The files outside src/ that the quoted paths in a file lead to */
const findNamed = (file: string): string[] => [...fs.readFileSync(file, 'utf8').matchAll(/['"`]((?:\.{1,2}\/)*[\w.-]+\/[\w./-]+)['"`]/g)]
	.flatMap(([, name]) => [path.join(path.dirname(file), name), path.normalize(name)])
	.flatMap(name => [name, `${name}.js`, `${name}.ts`])
	.filter(name => /^(tools|functions|docs|shots|\.agent|\.github)\//.test(name) && fs.existsSync(name) && fs.statSync(name).isFile());

test('nothing that is built into the game has a row that skips checks', () => {
	const code = findFiles('src').filter(file => /\.(tsx?|js)$/.test(file) && !/\.test\.tsx?$/.test(file));
	const built = [...new Set(['webpack.config.js', ...code].flatMap(findNamed))];

	expect(built).toEqual(expect.arrayContaining(['tools/title.js', 'tools/turn-loader.js', 'docs/shots/984-uncle.jpg']));
	expect(built.filter(file => !needsOf(file).includes('start'))).toEqual([]);
});

test('whatever a test reads runs the tests', () => {
	const read = [...new Set(tests.filter(file => !file.endsWith('/checks.test.ts')).flatMap(findNamed))];

	expect(read).toEqual(expect.arrayContaining(['docs/tuning.md', 'tools/board-server.mjs']));
	expect(read.filter(file => !needsOf(file).includes('tests'))).toEqual([]);
});

test('typecheck covers every test, as jest itself does not look at types', () => {
	const {include}: {include: string[]} = JSON.parse(fs.readFileSync('tsconfig.json', 'utf8'));

	expect(include).toContain('src');
	expect(findFiles('tools').filter(file => /\.test\.tsx?$/.test(file) && !include.includes(file))).toEqual([]);
});

test('the check that main asks for waits for all of it, and passes nothing without a plan', () => {
	const workflow = fs.readFileSync('.github/workflows/pr-validate.yml', 'utf8');
	const last = workflow.slice(workflow.indexOf('\n  lint-and-typecheck:'));

	expect(last).toContain('needs: [plan, check]');
	expect(last).toContain('RAN: ${{ needs.check.result }}');
	expect(last).toContain('if: always()');
	expect(last).toContain('test "$PLAN" = success && test -n "$WANTED" && test "$RAN" = "$WANTED"');
});

test('nothing goes live that did not start', () => {
	const workflow = fs.readFileSync('.github/workflows/deploy.yml', 'utf8');
	const [check, start, live, testSite] = ['npm run typecheck', 'node tools/smoke.mjs', '--branch "$GITHUB_REF_NAME"', '--branch dev'].map(text => workflow.indexOf(text));

	expect([check, start, live, testSite].every(at => at > 0)).toBe(true);
	expect([start > check, live > start, testSite > live]).toEqual([true, true, true]);
	// only the test site may fail without a word
	expect(workflow.match(/continue-on-error/g)).toHaveLength(1);
});

test('the shards hold every test once, and the slow ones lie apart', () => {
	const files = tests.map(file => path.resolve(file));

	for (const count of [1, 3, 4, 8]) {
		const shards = deal(files, count);

		expect(shards).toHaveLength(count);
		expect(shards.flat().sort()).toEqual([...files].sort());
		expect(deal([...files].reverse(), count)).toEqual(shards);
	}

	const secondsOf = (file: string): number => SlowFiles[Object.keys(SlowFiles).find(name => file.endsWith(`/${name}.test.ts`))] ?? 0;
	const seconds = deal(files, 4).map(shard => shard.reduce((sum, file) => sum + secondsOf(file), 0));

	expect(Math.max(...seconds)).toBeLessThan(Math.min(...seconds) * 1.3);

	expect(Object.keys(SlowFiles).filter(name => !files.some(file => file.endsWith(`/${name}.test.ts`)))).toEqual([]);
});
