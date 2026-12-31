// The tests of a pull request to dev: node tools/quick-tests.mjs 1/4     (#1104; which ones: tools/quick-tests-plan.js)
// Runs on the merge commit GitHub makes, whose first parent is dev. When it is not on one, or git cannot tell, everything runs.
import {execFileSync, spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';

const {planTests} = createRequire(import.meta.url)('./quick-tests-plan.js');
const git = (...asked) => execFileSync('git', asked, {encoding: 'utf8', maxBuffer: 1e8}).trim();
const readChanges = () => {
	try {
		// the checkout has this one commit alone
		if (git('rev-parse', '--is-shallow-repository') === 'true') git('fetch', '-q', '--no-tags', '--depth=2', 'origin', git('rev-parse', 'HEAD'));
		git('rev-parse', '--verify', '-q', 'HEAD^2');
		return git('diff', '--name-status', '--no-renames', '-z', 'HEAD^1', 'HEAD').split('\0').filter(Boolean)
			.reduce((rows, part, i) => (i % 2 ? rows.at(-1).push(part) : rows.push([part]), rows), []);
	} catch (e) {
		console.log(`What changed cannot be read: ${e.message}`);
		return null;
	}
};

const plan = planTests(readChanges()), shard = process.argv[2];
if (!/^\d+\/\d+$/.test(shard ?? '')) throw new Error('which shard: 1/4');
console.log(plan === 'all' ? 'All tests' : `Tests reached by:\n  ${plan.join('\n  ') || '(only text changed)'}`);
if (plan.length) {
	const {status} = spawnSync('npx', ['jest', `--shard=${shard}`, ...(plan === 'all' ? [] : ['--passWithNoTests', '--findRelatedTests', ...plan])], {stdio: 'inherit'});
	process.exit(status ?? 1);
}
