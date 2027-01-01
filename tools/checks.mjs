// The first job of pr-validate (#1104): says which checks run, for the jobs after it. Which: tools/checks-plan.js
//   node tools/checks.mjs     In a checkout; EVENT and BASE as GitHub names them (pull_request and dev, or push)
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {baseOf, readChangedLines, readPullRequest, readSinceLive} from './read-changes.mjs';
import {readDifferingParts} from './partmoor-differs.mjs';

const {UiEnter, needsOf, planChecks, uiBumpFiles} = createRequire(import.meta.url)('./checks-plan.js');
const {EVENT, BASE, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY} = process.env;
const isPull = EVENT === 'pull_request';
const files = (isPull ? readPullRequest() : readSinceLive())?.map(([, file]) => file) ?? null;
// A change of partmoor's version that touches interface parts alone counts as interface (#1228)
let asUi = [];
try {
	const base = baseOf(isPull);
	if (files?.some(file => file.startsWith('src/app/partmoor'))) {
		asUi = uiBumpFiles(files, file => readChangedLines(base, file), await readDifferingParts(base, files));
	}
} catch (e) {
	console.log(`Whether partmoor changed in the interface alone cannot be told: ${e.message}`);
}
const {checks, gates, builds} = planChecks(files, isPull && BASE === 'dev', asUi);

const byNeeds = {};
for (const file of files ?? []) (byNeeds[(asUi.includes(file) ? UiEnter : needsOf(file)).join(', ') || 'nothing'] ??= []).push(file);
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
