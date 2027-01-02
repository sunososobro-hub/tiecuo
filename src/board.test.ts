import * as fs from 'fs';
import * as path from 'path';

// the page is one HTML file, so its pure helpers are cut out between two marks and run here
const html = fs.readFileSync(path.join(__dirname, 'board.html'), 'utf8');
const source = html.slice(html.indexOf('// pure: helpers'), html.indexOf('// pure: end'));
const {parseBoards, toIssue, safeUrl, cellState, boardState, shortName, span, timeText, usualText, hoverText, layout, pace, limitOf, noteOf} = new Function(source +
	'return {parseBoards, toIssue, safeUrl, cellState, boardState, shortName, span, timeText, usualText, hoverText, layout, pace, limitOf, noteOf};')();

const Minute = 60e3, Now = Date.parse('2027-01-02T02:00:00Z');
const raw = (number: number, more: any = {}): any => ({
	number, title: `單 ${number}`, state: 'open', labels: [], updated_at: new Date(Now - Minute).toISOString(),
	html_url: `https://github.com/sunososobro-hub/partmoor/issues/${number}`, repository_url: 'https://api.github.com/repos/sunososobro-hub/partmoor', ...more
});
const issue = (number: number, more: any = {}): any => toIssue(raw(number, more), Now);
const label = (...names: string[]): any => ({labels: names.map(name => ({name}))});
const quiet = (ms: number): any => ({updated_at: new Date(Now - ms).toISOString()});
const waiting = (open: number, all = open): any => ({issue_dependencies_summary: {blocked_by: open, total_blocked_by: all}});

describe('the colour of a cell', () => {
	test.each([
		['closed', {state: 'closed'}, 'green'],
		['closed wins over every label', {state: 'closed', ...label('needs-owner', 'claimed'), ...waiting(1)}, 'green'],
		['needs the owner', label('needs-owner'), 'red'],
		['needs the owner, and somebody is on it', label('claimed', 'needs-owner'), 'red'],
		['somebody is on it', label('claimed'), 'blue'],
		['somebody is on it although it waits', {...label('claimed'), ...waiting(1)}, 'blue'],
		['waits for an open one', waiting(1, 2), 'waiting'],
		['all it waited for is closed', waiting(0, 2), 'ready'],
		['free', {}, 'ready'],
		['the label blocked says nothing', label('blocked'), 'ready'],
		['quiet for long, but nobody is on it', quiet(99 * Minute), 'ready']
	])('%s', (_, more, state) => expect(cellState(issue(1, more))).toBe(state));

	test('claimed turns red after 25 minutes, not at 25', () => {
		expect(cellState(issue(1, {...label('claimed'), ...quiet(25 * Minute)}))).toBe('blue');
		expect(cellState(issue(1, {...label('claimed'), ...quiet(25 * Minute + 1000)}))).toBe('red');
	});
});

test('the colour of a board', () => {
	expect(boardState(['green', 'blue', 'red', 'ready'])).toBe('red');
	expect(boardState(['green', 'green'])).toBe('green');
	expect(boardState(['ready', 'blue'])).toBe('blue');
	expect(boardState(['green', 'ready', 'waiting'])).toBe('blue');
	expect(boardState(['ready', 'waiting'])).toBe('ready');
	expect(boardState([])).toBe('ready');
});

test('which umbrellas the address asks for', () => {
	expect(parseBoards(null)).toEqual([{repo: 'partmoor', number: 227}]);
	expect(parseBoards('partmoor/227, mapmoor/8,partmoor/227')).toEqual([{repo: 'partmoor', number: 227}, {repo: 'mapmoor', number: 8}]);
	expect(parseBoards('other/repo/1,../x/2,partmoor,partmoor/0,<b>/1')).toEqual([]);
});

test('only links to the repositories of the owner', () => {
	expect(safeUrl('https://github.com/sunososobro-hub/partmoor/issues/1')).toBeTruthy();
	for (const url of ['https://github.com/sunososobro-hub-x/a/issues/1', 'https://github.com/other/a/issues/1', 'javascript:alert(1)', undefined]) expect(safeUrl(url)).toBeNull();
});

test('short names', () => {
	expect([
		'【improve】固定幀數和開場紀錄改用 partmoor 的 pace、startlog', '首頁到進場：進度合併、進場遮罩、下次開啟直接進哪裡', '自製島的切檔工具搬進 mapmoor（從 #8 拆出）',
		'【improve】附近能做什麼改用 partmoor 的 interact', '【Claude 專用】【畫面】雲蓮島：原本的廟、老街', '門：開關', '【只有標籤】', '一二三四五六七八九十一二三四五六'
	].map(shortName)).toEqual(['固定幀數和開場紀錄', '首頁到進場', '自製島的切檔工具', '附近能做什麼', '雲蓮島', '門：開關', '【只有標籤】', '一二三四五六七八九十一二三…']);
});

const Hour = 60 * Minute, Day = 24 * Hour;
/** opened this long ago, and closed after `spent` */
const opened = (ms: number): any => ({created_at: new Date(Now - ms).toISOString()});
const done = (spent: number, more: any = {}): any => ({...opened(9 * Day), state: 'closed', state_reason: 'completed', closed_at: new Date(Now - 9 * Day + spent).toISOString(), ...more});

test('a length of time', () => {
	expect([0, 59e3, 59 * Minute, 60 * Minute, 80 * Minute, 2 * Hour, 47 * Hour + 59 * Minute, 48 * Hour, 5 * Day + Hour].map(span))
		.toEqual(['0 分', '0 分', '59 分', '1 小時', '1 小時 20 分', '2 小時', '47 小時 59 分', '2 天', '5 天']);
	expect(span(-Minute)).toBe('0 分'); // the clock of this computer is behind
});

describe('the small line of a cell', () => {
	test.each([
		['green', done(80 * Minute), '花 1 小時 20 分'],
		['green, without the time it was closed', {...done(0), closed_at: null}, '做完'],
		['green, not planned', done(Hour, {state_reason: 'not_planned'}), '不做'],
		['green, a duplicate', done(Hour, {state_reason: 'duplicate'}), '不做'],
		['blue', {...label('claimed'), ...opened(80 * Minute)}, '已 1 小時 20 分'],
		['red, quiet for long', {...label('claimed'), ...opened(80 * Minute), ...quiet(40 * Minute)}, '已 1 小時 20 分，停 40 分'],
		['red, needs the owner', {...label('needs-owner'), ...opened(3 * Day), ...quiet(2 * Hour)}, '已 3 天，停 2 小時'],
		['waiting', {...waiting(1), ...opened(5 * Day)}, '開單 5 天'],
		['ready', opened(59 * Minute), '開單 59 分']
	])('%s', (_, more, text) => expect(timeText(issue(1, more), Now)).toBe(text));

	test('goes on while nothing is read, but not for one that is done', () => {
		expect(timeText(issue(1, {...label('claimed'), ...opened(59 * Minute)}), Now + Minute)).toBe('已 1 小時');
		expect(timeText(issue(1, done(Hour)), Now + Day)).toBe('花 1 小時');
	});
});

test('how long one takes: the middle one of at least three that are done', () => {
	const of = (...all: any[]): string => usualText(all.map((more, i) => issue(i + 1, more)));
	expect(of(done(Hour), done(2 * Hour))).toBe('');
	expect(of(done(9 * Hour), done(Hour), done(80 * Minute))).toBe('一張約 1 小時 20 分');
	expect(of(done(4 * Hour), done(Hour), done(2 * Hour), done(9 * Hour))).toBe('一張約 3 小時');
	// neither the open ones, nor the dropped ones, nor one without the time it was closed
	expect(of(done(Hour), done(2 * Hour), opened(Day), done(3 * Hour, {state_reason: 'not_planned'}), done(3 * Hour, {state_reason: 'duplicate'}), {...done(0), closed_at: null})).toBe('');
});

test('what the mouse shows, in Taipei time', () => {
	const times = {created_at: '2027-01-01T15:59:00Z', closed_at: '2027-01-01T16:05:00Z'};
	expect(hoverText(issue(1, {...times, state: 'closed'}))).toBe('單 1\n開單 2027-01-01 23:59\n關單 2027-01-02 00:05');
	expect(hoverText(issue(1, {...times, closed_at: null}))).toBe('單 1\n開單 2027-01-01 23:59');
});

describe('where the cells go', () => {
	const at = (issues: any[], waitsFor: any, isSteps = false): any => {
		const {cells, arrows, ...rest} = layout(issues, waitsFor, isSteps);
		return {...rest, cells: Object.fromEntries(cells.map((c: any) => [c.issue.number, [c.column, c.row]])), arrows: arrows.map((a: any) => [a.from, a.to].map(key => +key.split('#')[1]))};
	};
	const key = (number: number): string => issue(number).key;

	test('one row for each that can go on at the same time; one that waits is right of the other', () => {
		const list = [1, 2, 3].map(number => issue(number));
		expect(at(list, {[key(2)]: [issue(3)]})).toEqual({columns: 2, rows: 2, cells: {1: [0, 0], 3: [0, 1], 2: [1, 1]}, arrows: [[3, 2]]});
	});
	test('one of another umbrella gets a cell as well', () => {
		expect(at([issue(1)], {[key(1)]: [issue(9)]})).toEqual({columns: 2, rows: 1, cells: {9: [0, 0], 1: [1, 0]}, arrows: [[9, 1]]});
	});
	test('two after one, one after two, and no arrow for what the others say', () => {
		const list = [1, 2, 3, 4].map(number => issue(number));
		const waitsFor = {[key(2)]: [issue(1)], [key(3)]: [issue(1)], [key(4)]: [issue(2), issue(3), issue(1)]};
		expect(at(list, waitsFor)).toEqual({columns: 3, rows: 2, cells: {1: [0, 0], 2: [1, 0], 3: [1, 1], 4: [2, 1]}, arrows: [[1, 2], [1, 3], [2, 4], [3, 4]]});
	});
	test('on a narrow screen every cell has a row of its own', () => {
		const list = [1, 2, 3].map(number => issue(number));
		expect(at(list, {[key(2)]: [issue(1)], [key(3)]: [issue(2)]}, true)).toEqual({columns: 3, rows: 3, cells: {1: [0, 0], 2: [1, 1], 3: [2, 2]}, arrows: [[1, 2], [2, 3]]});
	});
	test('one that waits for two comes after both, also when the first of them is done with', () => {
		const list = [1, 2, 3].map(number => issue(number));
		expect(at([list[2], list[0], list[1]], {[key(3)]: [issue(1), issue(2)]}, true).cells).toEqual({1: [0, 0], 2: [0, 1], 3: [1, 2]});
	});
	test('what it waits for could not be read: no arrow, and still not free', () => {
		const one = issue(1, waiting(1));
		expect(at([one], {})).toEqual({columns: 1, rows: 1, cells: {1: [0, 0]}, arrows: []});
		expect(cellState(one)).toBe('waiting');
	});
	test('two that wait for each other, or for themselves, still get their cells', () => {
		const list = [1, 2].map(number => issue(number));
		expect(Object.keys(at(list, {[key(1)]: [issue(2), issue(1)], [key(2)]: [issue(1)]}).cells)).toEqual(['1', '2']);
	});
	test('no two cells in one place', () => {
		const list = Array.from({length: 9}, (_, i) => issue(i + 1));
		const waitsFor = Object.fromEntries(list.slice(2).map((one, i) => [one.key, [list[i], list[i >> 1]]]));
		for (const isSteps of [false, true]) {
			const places = Object.values(at(list, waitsFor, isSteps).cells).map(String);
			expect(new Set(places).size).toBe(9);
		}
	});
});

describe('the 60 requests of an hour', () => {
	const fresh: any = {left: null, reset: 0};
	const perHour = (boards: number, waits: number, every: any): number => boards * 60 * Minute / every.list + waits * 60 * Minute / every.waits;

	test('two and ten minutes while that is few enough, slower with more', () => {
		expect(pace(1, 3, fresh, Now)).toEqual({list: 2 * Minute, waits: 10 * Minute, until: 0});
		for (const [boards, waits] of [[1, 10], [3, 5], [10, 40]]) expect(perHour(boards, waits, pace(boards, waits, fresh, Now))).toBeLessThanOrEqual(50.001);
	});
	test('few left: they last until there are new ones', () => {
		const every = pace(1, 3, {left: 12, reset: Now + 30 * Minute}, Now);
		expect(perHour(1, 3, every) / 2).toBeLessThanOrEqual(12.001);
		expect(pace(1, 3, {left: 1, reset: Now + 30 * Minute}, Now).list).toBeLessThanOrEqual(30 * Minute);
	});
	test('none left: nothing is asked before there are new ones, and then again', () => {
		const limit = limitOf(403, (name: string) => ({'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Now / 1000 + 1200)} as any)[name] ?? null, Now, fresh);
		expect(pace(1, 3, limit, Now).until).toBe(Now + 20 * Minute);
		expect(pace(1, 3, limit, Now + 20 * Minute).until).toBe(0);
		expect(noteOf({readAt: Now, error: 403}, limit.reset, Now + 12 * Minute)).toBe('12 分鐘前的資料');
		expect(noteOf({readAt: 0, error: 403}, limit.reset, Now)).toBe('GitHub 的次數用完了，20 分鐘後再讀');
	});
	test('a short ban, and an answer that says nothing about it', () => {
		expect(limitOf(429, (name: string) => (name === 'retry-after' ? '60' : null), Now, fresh)).toEqual({left: 0, reset: Now + Minute});
		expect(limitOf(200, (): any => null, Now, fresh)).toBe(fresh);
	});
	test('the line over a board', () => {
		expect(noteOf({readAt: Now, error: 0}, 0, Now + 2 * Minute)).toBe('');
		expect(noteOf({readAt: Now, error: -1}, 0, Now + 3 * Minute)).toBe('3 分鐘前的資料');
		expect(noteOf({readAt: Now, error: 0}, 0, Now + 9 * Minute)).toBe('9 分鐘前的資料');
		expect(noteOf({readAt: 0, error: 404}, 0, Now)).toBe('找不到這張單');
		expect(noteOf({readAt: 0, error: 0}, 0, Now)).toBe('讀取中…');
	});
});
