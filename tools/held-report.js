// What holds dev back (#1228, docs/dev-line.md): which jobs are red, since which commit, and what was merged since. Pure.

/** Jobs that only gather what the others said */
const isCheck = name => !/^(plan|lint-and-typecheck|promote\b.*)$/.test(name);

/**
 * @param runs runs of pr-validate on dev, newest first, the first being the one that just failed: `{sha, jobs: {name: conclusion}}`
 * @returns for each red job: `since` the oldest commit of the unbroken red, `green` the last commit it passed on (null: not among these runs)
 */
function findRed(runs) {
	const [now, ...before] = runs;
	return Object.keys(now.jobs).filter(name => isCheck(name) && now.jobs[name] === 'failure').map(name => {
		let since = now.sha, green = null;
		for (const {sha, jobs} of before) {
			if (jobs[name] === 'success') {
				green = sha;
				break;
			}
			// skipped, cancelled or not there says nothing either way
			if (jobs[name] === 'failure') since = sha;
		}
		return {name, since, green};
	});
}

/** @param merged rows of the pull requests merged since the last commit where the red jobs were green */
function tellRed(red, merged) {
	if (!red.length) return '';
	const short = sha => sha.slice(0, 8);
	return [
		'## 哪一關紅',
		...red.map(({name, since, green}) => `- **${name}**：從 ${short(since)} 開始紅（上次綠：${green ? short(green) : '查過的紀錄裡沒有'}）`),
		'', '上次綠之後併進的 PR（新的在前）：', ...(merged.length ? merged.map(row => `- ${row}`) : ['- 查不到']),
		'', '處理（.agent/routine.md「dev 紅燈」）：先重跑紅的那一關一次；還是紅，從 dev 退掉弄紅的那張。不改基準、不加放行。'
	].join('\n');
}

module.exports = {findRed, tellRed};
