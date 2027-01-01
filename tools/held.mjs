// promote.yml runs this when dev did not pass: writes what holds it back (tools/held-report.js). In a full checkout; GH_TOKEN with actions: read.
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const {findRed, tellRed} = createRequire(import.meta.url)('./held-report.js');
const {GITHUB_REPOSITORY: Repo, GITHUB_RUN_ID: Run, GITHUB_SHA: Sha} = process.env;
/** How far back to look */
const Runs = 30;

const ask = path => JSON.parse(execFileSync('gh', ['api', `repos/${Repo}/${path}`], {encoding: 'utf8', maxBuffer: 1e8}));
const jobsOf = id => Object.fromEntries(ask(`actions/runs/${id}/jobs?per_page=100`).jobs.map(({name, conclusion}) => [name, conclusion]));

const runs = [{sha: Sha, jobs: jobsOf(Run)}];
const earlier = ask(`actions/workflows/pr-validate.yml/runs?branch=dev&event=push&status=completed&per_page=${Runs}`).workflow_runs
	.filter(({id, conclusion}) => String(id) !== Run && conclusion !== 'cancelled' && Number(id) < Number(Run));
for (const {id, head_sha} of earlier) {
	runs.push({sha: head_sha, jobs: jobsOf(id)});
	// enough once every red job has been seen green
	if (findRed(runs).every(({green}) => green)) break;
}

const red = findRed(runs);
// the oldest of the green commits covers them all
const greens = runs.map(({sha}) => sha).filter(sha => red.some(({green}) => green === sha));
const merged = greens.length ? execFileSync('git', ['log', '--first-parent', '--merges', '--format=%h%x09%s%x09%b%x00', `${greens.at(-1)}..${Sha}`], {encoding: 'utf8'})
	.split('\0').map(row => row.trim().split('\t')).filter(([, subject]) => /^Merge pull request #\d+/.test(subject ?? ''))
	.map(([sha, subject, body]) => `${/#\d+/.exec(subject)[0]} ${(body ?? '').split('\n')[0]}（${sha}）`) : [];
console.log(tellRed(red, merged));
