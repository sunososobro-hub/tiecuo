// The foreman's check for issues nobody picked up (#1108) and for its own free places (#1294): .agent/foreman.sh runs read-only against a made-up `gh`.
import {execFileSync} from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const ago = (hours: number): string => new Date(Date.now() - hours * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z');

type Extra = {title?: string; labels?: string[]; hours?: number; body?: string; comments?: string[]; user?: string; pr?: boolean};

const issue = (number: number, {title = `單 ${number}`, labels = ['P1'], hours = 48, body = '', comments = [], user = 'sunososobro-hub', pr = false}: Extra = {}): any =>
	({number, title, body, updated_at: ago(hours), draft: false, user: {login: user}, labels: labels.map(name => ({name})),
		comments: comments.length, texts: comments, ...(pr ? {pull_request: {}} : {})});

const run = (issues: any[], queue: string, pulls: any[] = [], claims: any[] = []): string => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foreman-'));
	const open = [
		issue(495, {body: 'level: 2', labels: ['needs-owner']}),
		issue(551, {body: `排隊：${queue}`, labels: ['needs-owner']}),
		...issues
	];
	const write = (name: string, value: unknown): void => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
	write('open.json', open);
	write('pulls.json', pulls);
	write('claims.json', claims);
	for (const one of open) write(`c${one.number}.json`, one.texts.map((body: string) => ({body, user: {login: 'sunososobro-hub'}})));
	// Answers what the script asks for; any write fails the run
	fs.writeFileSync(path.join(dir, 'gh'), `#!/usr/bin/env bash
cd "${dir}"
jqf=""; url=""; args=("$@")
for ((i=0; i<\${#args[@]}; i++)); do
  case "\${args[$i]}" in
    PATCH|POST) exit 9;;
    --jq) jqf="\${args[$((i+1))]}";;
    repos/*) url="\${args[$i]}";;
  esac
done
case "$url" in
  */comments?since=*) out=$(cat claims.json);;
  */issues/*/comments*) n="\${url#*/issues/}"; out=$(cat "c\${n%%/*}.json");;
  *'issues?state=open'*'&page=1') out=$(cat open.json);;
  *'pulls?state=open'*) out=$(cat pulls.json);;
  */actions/*) out='{"workflow_runs":[]}';;
  */issues) out='[{"state":"open","created_at":"2026-01-01T00:00:00Z"}]';;
  *) out='[]';;
esac
if [ -n "$jqf" ]; then jq -r "$jqf" <<<"$out"; else echo "$out"; fi
`, {mode: 0o755});
	try {
		return execFileSync('bash', [path.join(__dirname, '..', '.agent', 'foreman.sh'), '--read-only'],
			{encoding: 'utf8', env: {...process.env, PATH: `${dir}:${process.env.PATH}`}});
	} finally {
		fs.rmdirSync(dir, {recursive: true});
	}
};

const listed = (out: string, kind: string): number[] =>
	out.split('\n').filter(line => line.startsWith(`   ${kind} #`)).map(line => +line.match(/#(\d+)/)[1]);

test('lists what nobody picked up, and nothing that is left out on purpose', () => {
	const out = run([
		issue(1),
		issue(2, {labels: ['feat'], comments: ['看一下進度']}),
		issue(3, {comments: ['漏撿：不排，之前看過', '補充新的需求']}),
		issue(4, {body: '舊引擎的著色器凍結，不抽。'}),
		issue(5, {body: '先凍結：暫不開工。', comments: ['已解凍（擁有者）']}),
		issue(10, {user: 'someone'}),
		issue(11, {pr: true}),
		issue(12, {labels: ['P1', 'claimed']}),
		issue(13),
		issue(14, {hours: 3}),
		issue(15, {labels: ['畫面']}),
		issue(16, {labels: ['P1', 'needs-owner']}),
		issue(17, {labels: ['P1', 'needs-opus']}),
		issue(18, {labels: ['P1', '外包']}),
		issue(19, {title: '【GPT 專用】美術'}), // no model family is left out any more (#1294)
		issue(20),
		issue(21),
		issue(22),
		issue(23, {body: '先凍結：規格已定，暫不開工。'}),
		issue(24, {comments: ['定案：上線後再做，現在不派。']}),
		issue(25, {title: '【玩法】倖存者（上線後）'}),
		issue(26, {comments: ['[CF-Pages-Skip] 漏撿：不排，等資料']})
	], '#13', [
		{title: '修一下', body: '', head: {ref: 'item/20'}},
		{title: '河面（#21）', body: '', head: {ref: 'other'}},
		{title: '修一下', body: 'Closes #22', head: {ref: 'other2'}}
	]);
	expect(listed(out, '漏撿').sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 19]);
	expect(out).toContain('漏撿 6 張');
	expect(out).toContain('結論 GO');
});

test('blocked ones are freed only when everything written as blocking is closed', () => {
	const out = run([
		issue(30, {labels: ['blocked'], body: '**依賴**：#900（不用等 #31）'}),
		issue(31, {labels: ['blocked'], hours: 1, body: '**等什麼**：#901、#30 做完'}),
		issue(32, {labels: ['blocked'], body: '原因沒寫'}),
		issue(33, {labels: ['blocked'], body: '依賴：sunososobro-hub/mapmoor#5'}),
		issue(34, {labels: ['blocked'], body: '依賴：#900', comments: ['漏撿：不排，要真手機']})
	], '無');
	expect(listed(out, '可解除')).toEqual([30]);
	expect(listed(out, '擋著')).toEqual([31]);
	expect(listed(out, '漏撿')).toEqual([]);
	expect(out).toContain('可解除 1 張');
	expect(out).toContain('結論 GO');
});

test('nothing lost and no other yellow lamp stays STOP', () => {
	const out = run([issue(40, {labels: ['P1', 'claimed'], hours: 0}), issue(41, {hours: 1})], '無');
	expect(out).toContain('5 補單 🟢');
	expect(out).toContain('結論 STOP');
});

const many = (from: number, count: number, labels: string[], hours = 0): any[] =>
	Array.from({length: count}, (_, i) => issue(from + i, {labels: ['P1', 'claimed', ...labels], hours}));
const room = (out: string): number => +out.match(/這輪可接 (\d+)/)[1];

test('only the issues the foreman took itself use up its places', () => {
	const waiting = issue(60);
	const sentOnly = run([...many(100, 9, []), waiting], '#60');
	expect(sentOnly).toContain('在跑 9（總工頭 0/4、指名派工 9）');
	expect(room(sentOnly)).toBe(1);
	expect(sentOnly).toContain('結論 GO');

	expect(room(run([...many(100, 9, []), ...many(200, 3, ['總工頭']), waiting], '#60'))).toBe(1);

	const full = run([...many(100, 9, []), ...many(200, 4, ['總工頭']), waiting], '#60、#61');
	expect(full).toContain('在跑 13（總工頭 4/4、指名派工 9）');
	expect(room(full)).toBe(0);
	expect(full).toContain('結論 STOP（名額滿，總工頭 4 張在做');
});

test('the day limit counts every claim and leaves no place', () => {
	// The same full page comes back for every page asked for, so this is far over the limit
	const claims = Array.from({length: 100}, () => ({body: '認領（指名派工）', created_at: ago(1), user: {login: 'sunososobro-hub'}}));
	const out = run([issue(60)], '#60', [], claims);
	expect(out).toContain('1 煞車 🛑');
	expect(room(out)).toBe(0);
});

test('a sent worker that went quiet is still listed as stuck', () => {
	const out = run([...many(100, 1, [], 1), ...many(200, 1, ['總工頭'], 1)], '無');
	expect(out).toContain('3 卡住 🟡 2 張');
	expect(out).toContain('   單 #100 ');
	expect(out).toContain('   單 #200 ');
});
