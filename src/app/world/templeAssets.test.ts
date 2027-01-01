import * as fs from 'fs';
import * as path from 'path';

// temporary temple assets (#1033): temple.json is the only place that names them. The building is in ../town (town.test.ts)
const Folder = path.join(__dirname, '../../resources/reserved/temple');
const slots = JSON.parse(fs.readFileSync(path.join(Folder, '../../modelSlots.json'), 'utf8')).models;
const config = JSON.parse(fs.readFileSync(path.join(Folder, 'temple.json'), 'utf8'));
const files: Record<string, {file?: string; slot?: string}> = config.files;

test('every temple file named in temple.json exists, and nothing else is in the folder', () => {
	const named = Object.values(files).filter(entry => entry.file).map(entry => entry.file).sort();
	const stored = fs.readdirSync(Folder).filter(name => /\.(glb|webp)$/.test(name)).sort();

	expect(stored).toEqual(named);
});

test('every placed temple item has a file or a registered model', () => {
	for (const {item, at} of config.place) {
		expect(files[item]?.file ?? slots[files[item]?.slot]).toBeTruthy();
		expect(at).toHaveLength(3);
	}
});
