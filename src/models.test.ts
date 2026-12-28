import * as fs from 'fs';
import * as path from 'path';

// the page is one HTML file, so its pure helpers are cut out between two marks and run here
const html = fs.readFileSync(path.join(__dirname, 'models.html'), 'utf8');
const source = html.slice(html.indexOf('// pure: helpers'), html.indexOf('// pure: end'));
const {groupAssets, matches, searchText} = new Function(source + 'return {groupAssets, matches, searchText};')();

test('the maps of one surface become one card, and no asset is lost', () => {
	const assets = {
		a: {file: 'a.webp', zh: '柏油・顏色', group: '貼圖', sub: '道路'},
		b: {file: 'b.webp', zh: '柏油・法線', group: '貼圖', sub: '道路'},
		c: {file: 'c.webp', zh: '柏油・顏色', group: '貼圖', sub: '地面'},
		d: {file: 'd.webp', zh: '家具材質・柚木', group: '貼圖', sub: '家具材質'},
		e: {file: 'e.webp'}
	};
	const sets = groupAssets(assets);
	expect(sets.map((set: any) => [set.name, set.parts.map((p: any) => p.code)])).toEqual([
		['柏油', ['a', 'b']], ['柏油', ['c']], ['家具材質・柚木', ['d']], ['e', ['e']]
	]);
});

test('search wants every word, in any order', () => {
	const text = searchText('鐵捲門', 'shutter', '建物', '房屋零件');
	expect(matches(text, '建物 shutter')).toBe(true);
	expect(matches(text, '建物 樹')).toBe(false);
	expect(matches(text, '')).toBe(true);
});
