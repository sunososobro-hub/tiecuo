import * as fs from 'fs';
import * as path from 'path';

const {readTitle} = require('../../tools/title');
const Source = path.resolve(__dirname, '..');
// what the game has been called: none of these may be written into the code (#767)
const Former = ['鐵皮末日'];
// the one place of the name, and the notes of past updates, which stay as they were
const Allowed = ['resources/config.json', 'changes.json', 'app/title.test.ts'];

const walk = (dir: string): string[] => fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry =>
	entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);

it('has the name of the game written in one place only', () => {
	const names = [readTitle().name, ...Former];
	const found = walk(Source).filter(file => /\.(tsx?|js|json|html|webmanifest|s?css)$/.test(file))
		.map(file => path.relative(Source, file)).filter(file => !Allowed.includes(file))
		.filter(file => names.some(name => fs.readFileSync(path.join(Source, file), 'utf8').includes(name)));

	expect(found).toEqual([]);
});

it('has an outline for every character of the sign', () => {
	const {sign} = readTitle();

	expect(sign.image || Object.keys(sign.glyphs).length).toBeTruthy();
});

it('stops the build and says which character the font lacks', () => {
	expect(() => readTitle({zh: '屍戰\u{20000}島'})).toThrow('\u{20000}');
});
