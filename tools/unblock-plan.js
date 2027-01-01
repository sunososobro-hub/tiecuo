// Which merge turned dev red, and what to do about it (#1268, docs/dev-line.md). Pure; tools/unblock.mjs asks GitHub and does it.
const {needsOf} = require('./checks-plan.js');

/** Jobs that only gather what the others said */
const isCheck = name => !/^(plan|lint-and-typecheck|promote\b.*)$/.test(name);
/** The shards are dealt out anew with every test, so a test may move from one to another */
const kindOf = name => name.replace(/ \d+\/\d+$/, '');

/**
 * What a red job found too much or wrong, by names that stay the same from run to run. Empty: it did not get as far as measuring
 * (a download failed, a machine was lost), which says nothing about the code
 * @param log of the job as GitHub gives it
 */
function readMeasures(name, log) {
	const kind = kindOf(name);
	if (kind === 'lint, typecheck') return /error TS\d+|✖ \d+ problems?/.test(log) ? [kind] : [];
	// eslint-disable-next-line no-control-regex
	const lines = log.split('\n').map(line => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, '').replace(/\x1b\[[\d;]*m/g, '').trimEnd());
	if (kind === 'test') return [...new Set(lines.map(line => /^FAIL (\S+\.test\.\w+)/.exec(line)?.[1]).filter(Boolean))];
	/** The rows right below a heading, up to the colon before the numbers */
	const below = (heading, row) => {
		const start = lines.findIndex(line => heading.test(line));
		if (start < 0) return [];
		const rows = lines.slice(start + 1), end = rows.findIndex(line => !row.test(line));
		return rows.slice(0, end < 0 ? undefined : end).map(line => row.exec(line)[1]);
	};
	if (kind.startsWith('perfgate') || kind === 'build, smoke') return below(/^Too much \(/, /^ {2}([^:]+): /);
	if (kind.startsWith('not-worse')) return below(/^\*\*Worse than live:\*\*/, /^- ([^:]+): /);
	return [];
}

/** What one run says of a measure: 'red', 'green', or null when it did not get to measure it */
function stateOf(run, kind, measure) {
	const jobs = run.jobs.filter(({name}) => kindOf(name) === kind);
	if (jobs.some(({measures}) => measures.includes(measure))) return 'red';
	return jobs.length && jobs.every(({conclusion, measures}) => conclusion === 'success' || (conclusion === 'failure' && measures.length)) ? 'green' : null;
}

/** The same build always gives the same answer */
const isCertain = (kind, measure) => kind === 'lint, typecheck' || measure.startsWith('download ');

/**
 * @param runs of pr-validate on dev, newest first, the first one finished and red:
 *   `{sha, attempt, jobs: [{name, conclusion, measures}]}`
 * @returns for each thing that is red: `since` the oldest commit of the unbroken red, `green` the newest commit before it that was fine (null: not among
 *   these), `isSure` when it is no wobble: it was red in two runs, or after a second try, or cannot wobble
 */
function findReds(runs) {
	const [now, ...before] = runs, reds = [];
	for (const {name, conclusion, measures} of now.jobs) {
		if (!isCheck(name) || conclusion !== 'failure') continue;
		const kind = kindOf(name);
		for (const measure of measures) {
			if (reds.some(red => red.kind === kind && red.measure === measure)) continue;
			let since = now.sha, green = null, seen = 1;
			for (const run of before) {
				const state = stateOf(run, kind, measure);
				if (state === 'green') {
					green = run.sha;
					break;
				}
				if (state === 'red') {
					since = run.sha;
					seen++;
				}
			}
			reds.push({kind, name, measure, since, green, isSure: seen > 1 || now.attempt > 1 || isCertain(kind, measure)});
		}
	}
	return reds;
}

/** Jobs that failed without measuring anything */
const findLost = run => run.jobs.filter(({name, conclusion, measures}) => isCheck(name) && conclusion === 'failure' && !measures.length).map(({name}) => name);

/** One merge often turns several things red: the one that is quickest to measure tells who it was. not-worse builds the live version too, and draws */
const costOf = ({kind, measure}) => (isCertain(kind, measure) ? 0 : kind === 'test' ? 1 : kind.startsWith('perfgate') ? 2 : 3);

/**
 * What to do next. `blame`: find who it was among the merges since `green` and take it back. `rerun`: measure once more. `wait`: a newer run is measuring.
 * `ask`: no rule covers it, somebody has to look
 * @param isNewerRunning whether a newer run of dev is under way
 */
function decide(runs, isNewerRunning) {
	const reds = findReds(runs), sure = reds.filter(({isSure}) => isSure), lost = findLost(runs[0]);
	if (sure.length) {
		const known = sure.filter(({green}) => green).sort((a, b) => costOf(a) - costOf(b))[0];
		return known ? {act: 'blame', red: known} : {act: 'ask', why: `${sure.map(({measure}) => measure).join('、')}：查過的紀錄裡沒有綠過`};
	}
	if (isNewerRunning) return {act: 'wait', why: reds.length || lost.length ? '只紅過一次，較新的一輪正在量' : '檢查都綠，只是沒升上去，較新的一輪正在跑'};
	if (!reds.length && !lost.length) return {act: 'ask', why: '沒有檢查是紅的，卡在別的地方（看 promote 摘要）'};
	if (runs[0].attempt < 2) return {act: 'rerun', why: `只紅過一次：${[...reds.map(({measure}) => measure), ...lost].join('、')}`};
	return {act: 'ask', why: `重跑過還是沒量成：${lost.join('、')}`};
}

/** Whether a merge with these files could have done it: what never gets into the build cannot move a gate */
function canReach(kind, files) {
	const need = kind === 'test' || kind === 'lint, typecheck' ? 'tests' : 'start';
	return files.some(file => needsOf(file).includes(need));
}

/**
 * The first of `count` merges in a row, the last of which is red, by halves. When all before the last come out green, the last is measured too: a place
 * where it cannot be seen must not blame anybody
 * @param isRedAt asks for one of them by its number
 * @returns null when it cannot be seen here
 */
async function findFirstRed(count, isRedAt) {
	if (count === 1) return 0;
	let from = 0, to = count - 1;
	while (from < to) {
		const middle = (from + to) >> 1;
		if (await isRedAt(middle)) to = middle;
		else from = middle + 1;
	}
	return to < count - 1 || await isRedAt(to) ? to : null;
}

/** The number of the pull request a commit of dev came from; null for one that did not */
const pullOf = subject => {
	const found = /^Merge pull request #(\d+) /.exec(subject) ?? /\(#(\d+)\)$/.exec(subject);
	return found ? Number(found[1]) : null;
};
/** main merged back into dev: what it brought is live already */
const isFromMain = subject => /^Merge pull request #\d+ from [^/]+\/main$/.test(subject) || /^Merge (remote-tracking )?branch '(origin\/)?main'/.test(subject);

/** Whether the title of a pull request says it takes another back */
const takesBack = (title, number) => new RegExp(`(退回|退掉|revert)[^#]*#${number}(?!\\d)`, 'i').test(title);

/**
 * The issue a pull request belongs to: one its title or a closing line names, else the number of its branch. null when it names another repository only
 * @param pull `{title, body, head: {ref}}`
 */
function issueOf({title, body, head}) {
	const own = /(?<![\w/.-])#(\d+)/.exec(title) ?? /(?<![\w-])(?:closes|fixes|resolves|refs) *:? *#(\d+)/i.exec(body ?? '');
	if (own) return Number(own[1]);
	if (/\w#\d+/.test(title)) return null;
	const branch = /^item\/(\d+)(?!\d)/.exec(head.ref);
	return branch ? Number(branch[1]) : null;
}

module.exports = {canReach, decide, findFirstRed, findLost, findReds, isFromMain, issueOf, kindOf, pullOf, readMeasures, takesBack};
