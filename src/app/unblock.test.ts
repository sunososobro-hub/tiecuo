// The size asked of a pull request, and finding the merge that turned dev red (#1268, docs/dev-line.md)
interface Job {
	name: string;
	conclusion: string;
	measures: string[];
}
interface Run {
	sha: string;
	attempt: number;
	jobs: Job[];
}
interface Red {
	kind: string;
	name: string;
	measure: string;
	since: string;
	green: string | null;
	isSure: boolean;
}

const {canReach, decide, findFirstRed, findReds, isFromMain, issueOf, pullOf, readMeasures, takesBack}: {
	canReach(kind: string, files: string[]): boolean;
	decide(runs: Run[], isNewerRunning: boolean): {act: string; why?: string; red?: Red};
	findFirstRed(count: number, isRedAt: (i: number) => Promise<boolean>): Promise<number | null>;
	findReds(runs: Run[]): Red[];
	isFromMain(subject: string): boolean;
	issueOf(pull: {title: string; body?: string; head: {ref: string}}): number | null;
	pullOf(subject: string): number | null;
	readMeasures(name: string, log: string): string[];
	takesBack(title: string, number: number): boolean;
} = require('../../tools/unblock-plan.js');
const {judgeDownload}: {
	judgeDownload(limits: Record<string, number>, next: Record<string, number>, before: Record<string, number>): {worse: string[]; known: string[]};
} = require('../../tools/perfgate-compare.js');
const {planChecks}: {
	planChecks(files: string[], isQuick: boolean): {checks: {name: string; run: string}[]};
} = require('../../tools/checks-plan.js');

const limits = {codeKB: 1809, assetsKB: 105852};

test('a pull request that puts the download over is held, as #1255 would have been', () => {
	const {worse, known} = judgeDownload(limits, {codeKB: 2098, assetsKB: 105852}, {codeKB: 1949, assetsKB: 105852});

	expect(worse).toEqual(['download codeKB: 1809 -> 2098 (+289, +16.0%), 1949 without this pull request']);
	expect(known).toEqual([]);
});

test('the limit is the one dev has, no higher and no lower', () => {
	const before = {codeKB: 1809, assetsKB: 105852};

	expect(judgeDownload(limits, {codeKB: 1989, assetsKB: 116437}, before).worse).toEqual([]);
	expect(judgeDownload(limits, {codeKB: 1990, assetsKB: 116438}, before).worse).toHaveLength(2);
});

test('what was over already holds nobody else, unless they add to it', () => {
	const over = {codeKB: 2098, assetsKB: 105852};

	expect(judgeDownload(limits, {codeKB: 2108, assetsKB: 105852}, over)).toEqual({worse: [], known: [expect.stringContaining('codeKB')]});
	expect(judgeDownload(limits, {codeKB: 2130, assetsKB: 105852}, over).worse).toHaveLength(1);
});

test('without the sizes of dev nothing that is over gets through', () => {
	expect(judgeDownload(limits, {codeKB: 2098, assetsKB: 105852}, {}).worse).toHaveLength(1);
});

test('a pull request to dev is asked for its size once it is built', () => {
	expect(planChecks(['src/lib/a.ts'], true).checks.find(({name}) => name === 'build, smoke').run).toMatch(/ && node tools\/sizegate\.mjs$/);
});

const stamp = '2027-01-01T08:23:30.1234567Z ';
const logOf = (...lines: string[]): string => lines.map(line => stamp + line).join('\n');

test('the logs of red jobs give up what was red, by names without numbers', () => {
	expect(readMeasures('perfgate views', logOf('}', 'Too much (more than 10% over tools/perfgate-base.json, growing, or over the most memory):',
		'  download codeKB: 1809 -> 2098 (+289, +16.0%)', '  street draws: 279 -> 400 (+121, +43.4%)', 'Make it cheaper, or raise the base: no'))).toEqual(['download codeKB', 'street draws']);
	expect(readMeasures('not-worse game', logOf('**Worse than live:**', '- memory geometry MB: 51 -> 63.9 (+25.3%)', '', '| | live | next | |', '- no: row'))).toEqual(['memory geometry MB']);
	expect(readMeasures('test 2/4', logOf('FAIL src/app/a.test.ts', '\u001b[31mFAIL src/app/b.test.ts (9 s)\u001b[0m', 'FAIL src/app/a.test.ts'))).toEqual(['src/app/a.test.ts', 'src/app/b.test.ts']);
	expect(readMeasures('lint, typecheck', logOf('src/a.ts(1,2): error TS2322: no'))).toEqual(['lint, typecheck']);
	// a model that did not download
	expect(readMeasures('not-worse game', logOf('Error: live: the online models did not come: 358, failed 42.glb'))).toEqual([]);
	expect(readMeasures('lint, typecheck', logOf('npm error network'))).toEqual([]);
});

const run = (sha: string, measures: string[] | null, {attempt = 1, name = 'perfgate walk', conclusion = ''} = {}): Run => ({
	sha, attempt, jobs: [{name, conclusion: conclusion || (measures ? 'failure' : 'success'), measures: measures ?? []}, {name: 'promote / promote', conclusion: 'failure', measures: []}]
});

test('each thing that is red has its own beginning, also when the job was red before for another reason', () => {
	// 2027-01-01: assetsKB over, put right, and codeKB over in the next run: the job was never green in between
	const options = {name: 'perfgate views'};
	const runs = [run('ca51', ['download codeKB'], options), run('a2e1', ['download codeKB'], options), run('878a', ['download assetsKB'], options), run('68ab', null, options)];

	expect(findReds(runs)).toEqual([{kind: 'perfgate views', name: 'perfgate views', measure: 'download codeKB', since: 'a2e1', green: '878a', isSure: true}]);
	expect(decide(runs, true)).toMatchObject({act: 'blame', red: {since: 'a2e1', green: '878a'}});
});

test('a run that did not get to measure says nothing', () => {
	expect(findReds([run('c', ['memory geometryMB']), run('b', []), run('a', null, {conclusion: 'cancelled'}), run('9', null)])[0]).toMatchObject({since: 'c', green: '9', isSure: false});
});

test('a test is the same one in whatever shard it lies', () => {
	const file = 'src/a.test.ts';

	expect(findReds([run('b', [file], {name: 'test 1/4'}), run('a', [file], {name: 'test 3/4'}), run('9', null, {name: 'test 1/4'})])[0]).toMatchObject({kind: 'test', since: 'a', green: '9', isSure: true});
});

test('red once is measured again before anybody is blamed; a size is not, as it cannot wobble', () => {
	const wobble = [run('b', ['frame ms, drawn']), run('a', null)];

	expect(decide(wobble, false).act).toBe('rerun');
	expect(decide(wobble, true).act).toBe('wait');
	expect(decide([run('b', ['frame ms, drawn'], {attempt: 2}), run('a', null)], false).act).toBe('blame');
	expect(decide([run('b', ['download codeKB']), run('a', null)], false).act).toBe('blame');
});

test('of several red things the quickest to measure is followed', () => {
	const both = (sha: string): Run => ({sha, attempt: 1, jobs: [...run(sha, ['memory geometry MB'], {name: 'not-worse game'}).jobs, ...run(sha, ['memory geometryMB']).jobs]});
	const green: Run = {sha: '9', attempt: 1, jobs: [...run('9', null, {name: 'not-worse game'}).jobs, ...run('9', null).jobs]};

	expect(decide([both('b'), both('a'), green], false)).toMatchObject({act: 'blame', red: {name: 'perfgate walk', since: 'a', green: '9'}});
});

test('what is no code of ours is tried once more, and then somebody has to look', () => {
	expect(decide([run('b', []), run('a', null)], false).act).toBe('rerun');
	expect(decide([run('b', [], {attempt: 2}), run('a', null)], false).act).toBe('ask');
	// nothing but promote is red
	expect(decide([run('b', null), run('a', null)], true).act).toBe('wait');
	expect(decide([run('b', null), run('a', null)], false).act).toBe('ask');
	// never seen green
	expect(decide([run('b', ['x']), run('a', ['x'])], false).act).toBe('ask');
});

test('the first red merge is found by halves', async () => {
	for (const count of [2, 3, 8]) {
		for (let first = 0; first < count; first++) {
			const asked: number[] = [];

			expect(await findFirstRed(count, async i => {
				asked.push(i);

				return i >= first;
			})).toBe(first);
			expect(asked.length).toBeLessThanOrEqual(Math.ceil(Math.log2(count)) + 1);
		}
	}

	// One alone needs no measuring, and what cannot be seen here blames nobody
	expect(await findFirstRed(1, async () => false)).toBe(0);
	expect(await findFirstRed(3, async () => false)).toBeNull();
});

test('text blames nobody, and no gate blames a test', () => {
	expect(canReach('perfgate views', ['docs/a.md', 'src/a.test.ts'])).toBe(false);
	expect(canReach('test', ['src/a.test.ts'])).toBe(true);
	// the interface skips the gates of the 3D game, and still weighs on the download
	expect(canReach('perfgate views', ['src/app/ui/components/InfoModalPanel/InfoModalPanel.tsx'])).toBe(true);
});

test('a commit of dev leads to its pull request, and that to its issue', () => {
	expect(pullOf('Merge pull request #1255 from sunososobro-hub/item/1100-2')).toBe(1255);
	expect(pullOf('[CF-Pages-Skip] 派工暫行規則 (#1270)')).toBe(1270);
	expect(pullOf('改地面（#1228）')).toBeNull();
	expect(isFromMain('Merge pull request #1232 from sunososobro-hub/main')).toBe(true);
	expect(isFromMain('Merge pull request #1255 from sunososobro-hub/item/1100-2')).toBe(false);

	expect(issueOf({title: '[CF-Pages-Skip] #1194 老街', head: {ref: 'item/x'}})).toBe(1194);
	expect(issueOf({title: '改地面（#407）', head: {ref: 'item/1'}})).toBe(407);
	expect(issueOf({title: '改地面', body: 'Closes #12', head: {ref: 'item/1'}})).toBe(12);
	expect(issueOf({title: '改地面', head: {ref: 'item/1100-2'}})).toBe(1100);
	// the number is of another repository
	expect(issueOf({title: '坡地店家（mapmoor#69）', head: {ref: 'item/69'}})).toBeNull();
	expect(issueOf({title: '改地面', head: {ref: 'item/mapmoor-69'}})).toBeNull();
});

test('somebody who takes it back by hand is not got in the way of', () => {
	expect(takesBack('[CF-Pages-Skip] #1100 暫時退回 #1255（下載量超過效能基準）', 1255)).toBe(true);
	expect(takesBack('Revert "地面" #1255', 1255)).toBe(true);
	expect(takesBack('退回 #12551', 1255)).toBe(false);
	expect(takesBack('#1255 續作', 1255)).toBe(false);
});
