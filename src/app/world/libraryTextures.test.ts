import * as fs from 'fs';
import * as path from 'path';

const read = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources', name), 'utf8'));

it('has a place in the library and a bundled copy for every flat texture', () => {
	const list = read('libraryTextures.json');
	const urls = (Object.values(read('resources.json')) as {url: string}[]).map(r => r.url)
		.filter(url => url.startsWith('/textures/') && !url.includes('Inter'));

	expect(Object.keys(list.files).sort()).toEqual([...new Set(urls)].sort());

	for (const url of urls) {
		expect(fs.existsSync(path.join(__dirname, '../../resources', url))).toBe(true);
	}
});
