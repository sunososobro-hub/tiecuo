// The first job of pr-validate (#1104): says which checks run, for the jobs after it. Which: tools/checks-plan.js
//   node tools/checks.mjs     In a checkout of the merge commit GitHub makes
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {readPullRequest} from './read-changes.mjs';

const {needsOf, planChecks} = createRequire(import.meta.url)('./checks-plan.js');
const {GITHUB_OUTPUT, GITHUB_STEP_SUMMARY} = process.env;
const files = readPullRequest(), checks = planChecks(files);

const byNeeds = {};
for (const file of files ?? []) (byNeeds[needsOf(file).join(', ') || 'nothing'] ??= []).push(file);
const told = [
	`Runs: ${checks.map(({name}) => name).join('; ') || 'nothing'}`, '',
	...(files?.length ? Object.entries(byNeeds).map(([needs, list]) => `- ${needs}: ${list.length} files, ${list.slice(0, 5).join(' ')}${list.length > 5 ? ' …' : ''}`) : ['- what changed is not known: everything'])
].join('\n');
console.log(told);
if (GITHUB_STEP_SUMMARY) fs.appendFileSync(GITHUB_STEP_SUMMARY, `${told}\n`);
if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `checks=${JSON.stringify(checks)}\nwanted=${checks.length ? 'success' : 'skipped'}\n`);
