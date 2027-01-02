// What is on the home page (#1284): "home" of config.json through partmoor's homepage, as HomePage.tsx hands it over
import '../../../../../../partmoor/homepage/homepage.js';
import {HomeActions} from '~/lib/game/homeActions';
import * as config from '~/resources/config.json';
import * as fs from 'fs';
import * as path from 'path';

type Given = Partial<Record<string, {hidden?: boolean; sub?: string}>>;
type Shown = (string | [string, string[]])[];

const layout = config.home as PartmoorHomeLayout;

/** The rows somebody can see, a group with what is in it */
const show = (given: Given, modes: PartmoorHomeMode[] = layout.modes): Shown => {
	const actions = Object.fromEntries(HomeActions.map(name => [name, {onPick: (): void => undefined, ...given[name]}]));
	const names = (list: PartmoorMode[]): string[] => list.filter(mode => !mode.hidden).map(({label, sub}) => sub ? `${label}（${sub}）` : label);

	return Partmoor.homeModes(modes, actions).filter(mode => !mode.hidden).map(mode => mode.items ? [mode.label, names(mode.items)] : mode.label);
};

const fresh: Given = {resume: {hidden: true}, relax: {sub: '實驗中'}};
const infect = '當殭屍（▶\uFE0E 點這裡開始）';

test('two groups, the run through the hills and the settings; nobody is offered the duel', () => {
	expect(show(fresh)).toEqual([
		['殭屍模式', [infect, '打殭屍（測試中）', '排行榜']],
		['放鬆模式', ['浮潛（實驗中）', '看點猜點（開發中）', '排行榜']],
		'跑山計分',
		'國道',
		'設定'
	]);
	expect(layout.selected).toBe('infect');
});

test('what is going on comes first, and what is not open yet keeps its place without showing', () => {
	expect(show({relax: {sub: ''}})[0]).toBe('繼續');
	expect(show({...fresh, guess: {hidden: true}, 'guess-board': {hidden: true}})[1]).toEqual(['放鬆模式', ['浮潛（實驗中）']]);
	expect(show({...fresh, survival: {hidden: true}})[0]).toEqual(['殭屍模式', [infect, '排行榜']]);

	// the day the duel is back (#960) its row is where it belongs: only `hidden` goes
	const [, zombie] = layout.modes;
	const back = {...zombie, items: zombie.items.map(item => ({...item, hidden: false}))};
	expect(show(fresh, [back])).toEqual([['殭屍模式', [infect, '打殭屍（測試中）', '雙人連線（測試中）', '排行榜']]]);
});

test('every row has something to do, its own id, and the name it is counted by', () => {
	const rows = layout.modes.flatMap(mode => mode.items ?? [mode]);
	const ids = [...rows, ...layout.modes.filter(mode => mode.items)].map(({id}) => id);

	expect(rows.map(({id, action}) => action ?? id).filter(name => !(HomeActions as readonly string[]).includes(name))).toEqual([]);
	expect(new Set(ids).size).toBe(ids.length);
	expect(Object.fromEntries(rows.map(({id, stat}) => [id, stat]))).toEqual({
		resume: 'home-resume', infect: 'home-infect', survival: 'home-survival', duel: undefined, board: 'home-board',
		relax: 'home-relax', guess: 'entry-guess', 'guess-board': 'guess-board', race: 'home-race', freeway: 'home-freeway', settings: 'home-settings'
	});
});

test('the picture behind goes with the chosen row (#1404), and every one of them is shipped', () => {
	const at = (id: string): string => {
		const found = Partmoor.homePicture(layout.modes, layout.background, id);

		return found === 'keep' ? found : found.image as string;
	};

	expect(['zombie', 'infect', 'survival', 'board'].map(at)).toEqual(Array(4).fill('home-bg.jpg'));
	expect(['calm', 'relax', 'guess', 'guess-board'].map(at)).toEqual(['home-dive.jpg', 'home-dive.jpg', 'home-guess.jpg', 'home-dive.jpg']);
	// what was there stays
	expect(['resume', 'settings'].map(at)).toEqual(['keep', 'keep']);

	const files = ['infect', 'relax', 'guess'].map(at);
	expect(files.filter(file => !fs.existsSync(path.join(__dirname, '../../../../../resources/reserved', file)))).toEqual([]);
});
