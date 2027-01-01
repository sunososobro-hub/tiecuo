// Which checks a change runs, which tests a pull request to dev runs, and how the shards are dealt out (#1104)
import * as fs from 'fs';
import * as path from 'path';

const {planTests, ReadsCode}: {
	planTests(changes: string[][] | null): 'all' | string[];
	ReadsCode: string[];
} = require('../../tools/quick-tests-plan.js');
const {Everything, needsOf, planChecks}: {
	Everything: string[];
	needsOf(file: string): string[];
	planChecks(files: string[] | null, isQuick: boolean): Record<'checks' | 'gates', {name: string; run: string}[]> & {builds: string[]};
} = require('../../tools/checks-plan.js');
const {deal, Slow}: {
	deal(files: string[], shardCount: number): string[][];
	Slow: Record<string, number>;
} = require('../../tools/jest-sequencer.js');

const findTests = (folder: string): string[] => fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
	const file = `${folder}/${entry.name}`;

	return entry.isDirectory() ? findTests(file) : /\.test\.tsx?$/.test(entry.name) ? [file] : [];
});
const tests = findTests('src');
const namesOf = (files: string[] | null, isQuick: boolean): string[] => {
	const {checks, gates, builds} = planChecks(files, isQuick);

	return [...checks, ...gates].map(({name}) => name).concat(builds);
};
const Tests = ['lint, typecheck', 'test 1/4', 'test 2/4', 'test 3/4', 'test 4/4'];
const QuickTests = ['lint, typecheck', ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => `test ${i}/8`)];
const Perfgate = ['perfgate views', 'perfgate walk', 'perfgate online'];
const NotWorse = ['not-worse files', 'not-worse game', 'not-worse enter'];

test('what reaches the game, or is not known, runs every check before main moves', () => {
	for (const files of [
		null, [], ['src/lib/a.ts'], ['src/resources/config.json'], ['partmoor/people.js'], ['mapmoor/VERSION'], ['package-lock.json'], ['tools/preview.mjs'],
		['tools/memory-probe.js'], ['tools/built/doorModel.ts'], ['.github/workflows/pr-validate.yml'], ['tools/checks-plan.js'], ['something/new.xyz'],
		['README.md', 'functions/api/ev.js', 'src/lib/a.ts']
	]) {
		expect([files, namesOf(files, false)]).toEqual([files, [...Tests, ...Perfgate, ...NotWorse, 'next', 'live']]);
		expect([files, namesOf(files, true)]).toEqual([files, [...QuickTests, 'build, smoke']]);
	}
});

test('what surely does not reach the game runs only what it can break', () => {
	const rows: [string, string[], string[]][] = [
		['docs/map-rules.md', [], []], ['shots/debug.jpg', [], []], ['.agent/routine.md', [], []],
		['docs/tuning.md', Tests, QuickTests], ['.agent/foreman.sh', Tests, QuickTests], ['src/lib/a.test.ts', Tests, QuickTests], ['functions/api/ev.js', Tests, QuickTests],
		['tools/map/upload.py', Tests, QuickTests], ['.github/workflows/map-island.yml', Tests, QuickTests],
		['tools/perfgate-base.json', [...Tests, ...Perfgate, 'next'], QuickTests], ['tools/promotegate-accept.json', [...Tests, ...NotWorse, 'next', 'live'], QuickTests],
		['tools/smoke.play.js', [...Tests, 'build, smoke'], [...QuickTests, 'build, smoke']]
	];

	for (const [file, full, quick] of rows) {
		expect([file, namesOf([file], false), namesOf([file], true)]).toEqual([file, full, quick]);
	}

	// each adds its own
	expect(namesOf(['tools/perfgate.mjs', 'tools/promotegate.mjs', 'README.md'], false)).toEqual([...Tests, ...Perfgate, ...NotWorse, 'next', 'live']);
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
	expect(built.filter(file => needsOf(file) !== Everything)).toEqual([]);
});

test('whatever a test reads runs the tests', () => {
	const read = [...new Set(tests.filter(file => !file.endsWith('/quickTests.test.ts')).flatMap(findNamed))];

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
	const last = workflow.slice(workflow.indexOf('\n  lint-and-typecheck:'), workflow.indexOf('\n  test-site:'));

	expect(last).toContain('needs: [plan, check, build, gate]');
	expect(last).toContain('RAN: ${{ needs.check.result }} ${{ needs.build.result }} ${{ needs.gate.result }}');
	expect(last).toContain('if: always()');
	expect(last).toContain('test "$PLAN" = success && test -n "$WANTED" && test "$RAN" = "$WANTED"');
});

test('runs of dev go side by side, and none of them can take main or the test site back (#1278)', () => {
	const [validate, promote, deploy] = ['pr-validate', 'promote', 'deploy'].map(name => fs.readFileSync(`.github/workflows/${name}.yml`, 'utf8'));
	const testSite = validate.slice(validate.indexOf('\n  test-site:'), validate.indexOf('\n  promote:'));

	expect(validate).toContain("group: pr-validate-${{ github.event_name == 'push' && github.sha || github.ref }}");
	// one by one, and the one waiting is not cancelled by the next
	expect(testSite).toContain('concurrency: { group: test-site, queue: max }');
	// the push is never forced; who loses the race looks again
	expect(promote).not.toMatch(/--force|git push (-f|.*\+)/);
	expect(promote).toMatch(/for turn in 1 2 3; do\n\s+git fetch -q origin main\n\s+if git merge-base --is-ancestor HEAD origin\/main; then .*exit 0; fi/);
	// production takes the newest main, whichever run calls it
	expect(promote).toMatch(/uses: \.\/\.github\/workflows\/deploy\.yml\n\s+with:\n\s+branch: main/);
	expect(deploy).toContain("ref: '${{ inputs.branch || github.sha }}'");
});

test('a change of code runs the tests it reaches, and those that read code as text', () => {
	expect(planTests([['M', 'src/lib/a.ts'], ['A', 'src/app/B.tsx'], ['M', 'docs/map-rules.md']])).toEqual(['src/lib/a.ts', 'src/app/B.tsx', ...ReadsCode]);
});

test('text alone runs none', () => {
	expect(planTests([['M', 'README.md'], ['D', 'docs/shots/a.webp']])).toEqual([]);
});

test('whatever jest cannot follow runs everything', () => {
	for (const file of [
		'src/resources/config.json', 'src/app/a.scss', '.agent/foreman.sh', 'functions/api/ev.js', 'src/types.d.ts', 'tools/map/upload.py', 'partmoor/people.js', 'mapmoor/VERSION', 'package-lock.json',
		'jest.config.ts', '.github/workflows/deploy.yml', 'docs/tuning.md', 'docs/multiplayer.md', 'something/new.xyz'
	]) {
		expect([file, planTests([['M', 'src/lib/a.ts'], ['M', file]])]).toEqual([file, 'all']);
	}

	expect(planTests([['D', 'src/lib/a.ts']])).toBe('all');
	expect(planTests([])).toBe('all');
	expect(planTests(null)).toBe('all');
});

test('every test that names a code file it reads is in the list', () => {
	const reads = tests.filter(file => {
		const text = fs.readFileSync(file, 'utf8');

		return /readFileSync/.test(text) && /'(src|app|lib|\.\.?)\/[^']*\.tsx?'/.test(text) && !file.endsWith('/quickTests.test.ts');
	});

	expect(ReadsCode.filter(file => !fs.existsSync(file))).toEqual([]);
	expect(reads.filter(file => !ReadsCode.includes(file))).toEqual([]);
});

test('the shards hold every test once, and the slow ones lie apart', () => {
	const files = tests.map(file => path.resolve(file));

	for (const count of [1, 3, 4, 8]) {
		const shards = deal(files, count);

		expect(shards).toHaveLength(count);
		expect(shards.flat().sort()).toEqual([...files].sort());
		expect(deal([...files].reverse(), count)).toEqual(shards);
	}

	const secondsOf = (file: string): number => Slow[Object.keys(Slow).find(name => file.endsWith(`/${name}.test.ts`))] ?? 0;
	const seconds = deal(files, 4).map(shard => shard.reduce((sum, file) => sum + secondsOf(file), 0));

	expect(Math.max(...seconds)).toBeLessThan(Math.min(...seconds) * 1.3);

	expect(Object.keys(Slow).filter(name => !files.some(file => file.endsWith(`/${name}.test.ts`)))).toEqual([]);
});
