// Which tests a pull request to dev runs, and how the shards are dealt out (#1104)
import * as fs from 'fs';
import * as path from 'path';

const {planTests, ReadsCode}: {
	planTests(changes: string[][] | null): 'all' | string[];
	ReadsCode: string[];
} = require('../../tools/quick-tests-plan.js');
const {deal, Slow}: {
	deal(files: string[], shardCount: number): string[][];
	Slow: Record<string, number>;
} = require('../../tools/jest-sequencer.js');

const findTests = (folder: string): string[] => fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
	const file = `${folder}/${entry.name}`;

	return entry.isDirectory() ? findTests(file) : /\.test\.tsx?$/.test(entry.name) ? [file] : [];
});
const tests = findTests('src');

test('a change of code runs the tests it reaches, and those that read code as text', () => {
	expect(planTests([['M', 'src/lib/a.ts'], ['A', 'src/app/B.tsx'], ['M', 'docs/map-rules.md']])).toEqual(['src/lib/a.ts', 'src/app/B.tsx', ...ReadsCode]);
});

test('text alone runs none', () => {
	expect(planTests([['M', 'README.md'], ['D', 'docs/shots/a.webp']])).toEqual([]);
});

test('whatever jest cannot follow runs everything', () => {
	for (const file of [
		'src/resources/config.json', 'src/app/a.scss', 'src/types.d.ts', 'tools/map/profile.py', 'partmoor/people.js', 'mapmoor/VERSION', 'package-lock.json',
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

	for (const count of [1, 3, 4]) {
		const shards = deal(files, count);

		expect(shards).toHaveLength(count);
		expect(shards.flat().sort()).toEqual([...files].sort());
		expect(deal([...files].reverse(), count)).toEqual(shards);
	}

	for (const shard of deal(files, 4)) {
		expect(shard.filter(file => /interiors\/(walkIn|upstairs)(S\w+)?\.|wallWalk\/(wallWalk|indoors)(Long|City)?\./.test(file)).length).toBeLessThan(4);
	}

	expect(Object.keys(Slow).filter(name => !files.some(file => file.endsWith(`/${name}.test.ts`)))).toEqual([]);
});
