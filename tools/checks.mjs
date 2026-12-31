// The first job of pr-validate (#1104): says which checks run, for the jobs after it. Which: tools/checks-plan.js
//   node tools/checks.mjs     In a checkout; EVENT and BASE as GitHub names them (pull_request and dev, or push)
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {readPullRequest, readSinceLive} from './read-changes.mjs';

const {needsOf, planChecks} = createRequire(import.meta.url)('./checks-plan.js');
const {EVENT, BASE, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY} = process.env;
const isPull = EVENT === 'pull_request';
const files = (isPull ? readPullRequest() : readSinceLive())?.map(([, file]) => file) ?? null;
const {checks, gates, builds} = planChecks(files, isPull && BASE === 'dev');

const byNeeds = {};
for (const file of files ?? []) (byNeeds[needsOf(file).join(', ') || 'nothing'] ??= []).push(file);
const told = [
	`Runs: ${[...checks, ...gates].map(({name}) => name).join('; ') || 'nothing'}`, '',
	...(files?.length ? Object.entries(byNeeds).map(([needs, list]) => `- ${needs}: ${list.length} files, ${list.slice(0, 5).join(' ')}${list.length > 5 ? ' …' : ''}`) : ['- what changed is not known: everything'])
].join('\n');
console.log(told);
if (GITHUB_STEP_SUMMARY) fs.appendFileSync(GITHUB_STEP_SUMMARY, `${told}\n`);
if (GITHUB_OUTPUT) {
	const lists = {checks, builds, gates};
	const wanted = Object.values(lists).map(list => (list.length ? 'success' : 'skipped')).join(' ');
	fs.appendFileSync(GITHUB_OUTPUT, `${Object.entries(lists).map(([name, list]) => `${name}=${JSON.stringify(list)}\n`).join('')}wanted=${wanted}\n`);
}
