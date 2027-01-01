// The layer of the interface (#1228, docs/dev-line.md): what is the interface alone skips the gates of the 3D game, so what that rests on is kept true here
import * as fs from 'fs';
import * as path from 'path';

const {Everything, Ui, UiEnter, SharedUi, InGame, UiParts, needsOf, planChecks, uiBumpFiles}: {
	Everything: string[];
	Ui: string[];
	UiEnter: string[];
	SharedUi: string[];
	InGame: RegExp;
	UiParts: string[];
	needsOf(file: string): string[];
	planChecks(files: string[], isQuick: boolean, asUi?: string[]): Record<'checks' | 'gates', {name: string; run: string}[]> & {builds: string[]};
	uiBumpFiles(files: string[], linesOf: (file: string) => string[], differs: string[] | null): string[];
} = require('../../tools/checks-plan.js');
const {findRed, tellRed}: {
	findRed(runs: {sha: string; jobs: Record<string, string>}[]): {name: string; since: string; green: string}[];
	tellRed(red: {name: string; since: string; green: string}[], merged: string[]): string;
} = require('../../tools/held-report.js');

const findFiles = (folder: string): string[] => fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => (
	entry.isDirectory() ? findFiles(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]
));
const code = findFiles('src').filter(file => /\.(tsx?|js)$/.test(file) && !/\.test\.tsx?$|\.d\.ts$/.test(file));
const resolve = (from: string, name: string): string => {
	const base = name.startsWith('~/') ? `src/${name.slice(2)}` : name.startsWith('.') ? path.join(path.dirname(from), name) : null;

	return base && ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx'].map(end => base + end).find(file => fs.existsSync(file) && fs.statSync(file).isFile());
};
/** Who imports what */
const imports = new Map(code.map(file => [file, [...fs.readFileSync(file, 'utf8').matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\()['"]([^'"]+)['"]/g)]
	.map(([, name]) => resolve(file, name)).filter(Boolean)]));
const isUi = (file: string): boolean => file.startsWith('src/app/ui/');

/** src/app/ui files that a file outside it reaches. UISystem mounting UI.tsx is how the interface gets on the page, and reaches all of it */
function findShared(graph: Map<string, string[]>): string[] {
	const found = new Set<string>(), left = [...graph].filter(([from]) => !isUi(from))
		.flatMap(([from, to]) => to.filter(file => isUi(file) && !(from === 'src/app/systems/UISystem.ts' && file === 'src/app/ui/UI.tsx')));

	while (left.length) {
		const file = left.pop();
		if (!found.has(file) && isUi(file)) {
			found.add(file);
			left.push(...(graph.get(file) ?? []));
		}
	}

	return [...found].sort();
}

const Tests8 = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `test ${i}/8`);
const Full = ['lint, typecheck', 'test 1/4', 'test 2/4', 'test 3/4', 'test 4/4', 'perfgate views', 'perfgate walk', 'perfgate online',
	'not-worse files', 'not-worse game', 'not-worse enter', 'next', 'live'];
const namesOf = (files: string[], asUi?: string[]): string[] => {
	const {checks, gates, builds} = planChecks(files, false, asUi);

	return [...checks, ...gates].map(({name}) => name).concat(builds);
};

test('the interface alone opens no gate of the 3D game', () => {
	expect(namesOf(['src/app/ui/components/InfoModalPanel/InfoModalPanel.tsx', 'README.md'])).toEqual(['lint, typecheck', ...Tests8, 'build, smoke']);
});

test('the interface on the way into the game is also timed on the way in, and nothing more', () => {
	for (const file of ['src/app/ui/components/screens/Menu/Menu.tsx', 'src/app/ui/components/screens/Menu/Menu.scss', 'partmoor/modelist/modelist.js', 'partmoor/homepage/homepage.js', 'partmoor/menu.js']) {
		expect([file, namesOf([file, 'src/app/ui/components/TimePanel/TimePanel.tsx'])])
			.toEqual([file, ['lint, typecheck', ...Tests8, 'build, smoke', 'not-worse enter', 'next', 'live']]);
	}
});

test('a mix, what is not known, and what the game shares run everything', () => {
	const menu = 'src/app/ui/components/screens/Menu/Menu.tsx';

	for (const file of ['src/lib/a.ts', 'something/new.xyz', 'partmoor/ground.js', 'src/app/partmoorRelease.ts', 'src/app/partmoorLocal.ts', ...SharedUi]) {
		expect([file, namesOf([menu, file])]).toEqual([file, Full]);
	}
});

test('what the game or the systems import out of the interface folder is not in the layer', () => {
	// red: someone added or removed such an import. Make SharedUi in tools/checks-plan.js say what is found here
	expect(findShared(imports)).toEqual([...SharedUi].sort());
	expect(SharedUi.filter(file => needsOf(file) !== Everything)).toEqual([]);

	// and that is how a new one is found
	const more = new Map(imports).set('src/app/world/new.ts', ['src/app/ui/components/Panel/Panel.tsx']);
	expect(findShared(more)).toContain('src/app/ui/components/Panel/Panel.tsx');
});

test('panels counted as opened in the game are imported by nothing on the way in', () => {
	const strangers = [...imports].filter(([from]) => !InGame.test(from) && from !== 'src/app/ui/components/screens/MainScreen/MainScreen.tsx')
		.flatMap(([from, to]) => to.filter(file => InGame.test(file)).map(file => `${from} -> ${file}`));

	expect(strangers).toEqual([]);
	expect(needsOf('src/app/ui/components/RecordsModalPanel/RecordsModalPanel.tsx')).toBe(Ui);
	expect(needsOf('src/app/ui/components/SettingsModalPanel/Setting.tsx')).toBe(UiEnter);
});

test('only the interface calls the shared parts counted as interface', () => {
	const calls: Record<string, string> = {modelist: 'createModeList', homepage: 'createHomePage', menu: 'createMenu', titlesign: 'createTitleSign'};

	expect(Object.keys(calls).sort()).toEqual([...UiParts].sort());

	// the names are still the ones in use
	expect(code.some(file => fs.readFileSync(file, 'utf8').includes('Partmoor.createMenu('))).toBe(true);

	for (const call of Object.values(calls)) {
		const callers = code.filter(file => fs.readFileSync(file, 'utf8').includes(`Partmoor.${call}(`));

		expect(callers.filter(file => !isUi(file) || SharedUi.includes(file))).toEqual([]);
	}
});

test('a partmoor release that differs in interface parts alone is the interface, anything else is not', () => {
	const files = ['src/app/partmoorRelease.ts', 'src/app/partmoorLocal.ts', 'partmoor/modelist/modelist.js', 'partmoor/VERSION', 'src/app/ui/components/screens/Menu/Menu.tsx'];
	const lines: Record<string, string[]> = {
		'src/app/partmoorRelease.ts': [`export const Pin = '${'a'.repeat(40)}';`, `export const Pin = '${'b'.repeat(40)}';`],
		'src/app/partmoorLocal.ts': ['import \'../../partmoor/modelist/modelist.js\';']
	};
	const through = (more: string[] = [], changed = lines, differs: string[] = ['modelist', 'menu']): string[] => (
		uiBumpFiles([...files, ...more], file => changed[file] ?? [], differs)
	);

	expect(through()).toEqual(files.slice(0, 4));
	expect(namesOf(files, through())).not.toContain('perfgate walk');
	// the release, a copy or an import of another part; another line of the release file; not known
	expect(through([], lines, ['modelist', 'ground'])).toEqual([]);
	expect(through(['partmoor/ground.js'])).toEqual([]);
	expect(through([], {...lines, 'src/app/partmoorLocal.ts': ['import \'../../partmoor/rain.js\';']})).toEqual([]);
	expect(through([], {...lines, 'src/app/partmoorRelease.ts': [...lines['src/app/partmoorRelease.ts'], 'const CDN = \'x\';']})).toEqual([]);
	expect(uiBumpFiles(files, file => lines[file] ?? [], null)).toEqual([]);
	expect(namesOf(files, [])).toEqual(Full);
});

test('a red dev says which job, since when, and what was merged since', () => {
	const red = findRed([
		{sha: 'ccc', jobs: {plan: 'success', 'perfgate walk': 'failure', 'test 1/4': 'success', 'lint-and-typecheck': 'failure', 'promote / promote': 'failure'}},
		{sha: 'bbb', jobs: {'perfgate walk': 'skipped'}},
		{sha: 'aaa', jobs: {'perfgate walk': 'failure'}},
		{sha: '999', jobs: {'perfgate walk': 'success'}},
		{sha: '888', jobs: {'perfgate walk': 'failure'}}
	]);

	expect(red).toEqual([{name: 'perfgate walk', since: 'aaa', green: '999'}]);
	expect(tellRed(red, ['#1 改地面'])).toContain('**perfgate walk**：從 aaa 開始紅（上次綠：999）');
	expect(tellRed(red, ['#1 改地面'])).toContain('- #1 改地面');
	expect(tellRed([], [])).toBe('');
});
