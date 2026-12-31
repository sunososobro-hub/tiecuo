// The tests of a pull request to dev: node tools/quick-tests.mjs 1/4     (#1104; which ones: tools/quick-tests-plan.js)
// When git cannot tell what changed, everything runs.
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {readPullRequest} from './read-changes.mjs';

const {planTests} = createRequire(import.meta.url)('./quick-tests-plan.js');

const plan = planTests(readPullRequest()), shard = process.argv[2];
if (!/^\d+\/\d+$/.test(shard ?? '')) throw new Error('which shard: 1/4');
console.log(plan === 'all' ? 'All tests' : `Tests reached by:\n  ${plan.join('\n  ') || '(only text changed)'}`);
if (plan.length) {
	const {status} = spawnSync('npx', ['jest', `--shard=${shard}`, ...(plan === 'all' ? [] : ['--passWithNoTests', '--findRelatedTests', ...plan])], {stdio: 'inherit'});
	process.exit(status ?? 1);
}
