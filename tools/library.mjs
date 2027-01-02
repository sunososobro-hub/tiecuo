// Bring everything this game takes from the model library up to date with a meshmoor checkout, in one go:
//   node tools/library.mjs ../meshmoor [--no-models] && python3 tools/textures.py
//   1. tools/models.mjs            models, house parts and tree pictures, with their sizes
//   2. libraryTextures.json        flat textures: our file -> its place in the library
//   3. libraryFiles.json           files the code asks for by path: place in the library -> our copy. To use another file, add its line here first
//                                  the plants of src/app/objects/models/plantList.ts get their lines here by themselves
//   4. tools/library-list.json     what the library has (as on R2), for the test that nothing is missing or old (src/app/world/library.test.ts)
// The copies are what the game falls back to when R2 cannot be reached, so they must be the same files as there.
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const from = process.argv[2], here = import.meta.dirname, root = path.join(here, '../src/resources'), run = (...a) => execFileSync(...a, {maxBuffer: 1e9}).toString();
const read = f => JSON.parse(fs.readFileSync(f)), write = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, '\t') + '\n');
const ref = run('git', ['-C', from, 'rev-parse', 'HEAD']).trim();
if (run('git', ['-C', from, 'status', '--porcelain']).trim()) throw new Error('The meshmoor checkout has changes that are not committed: players could not get those files');
if (!process.argv.includes('--no-models')) process.stdout.write(run('node', [path.join(here, 'models.mjs'), from]));

const textures = path.join(root, 'libraryTextures.json'), {files} = read(textures);
for (const [local, file] of Object.entries(files)) fs.copyFileSync(path.join(from, file), path.join(root, local));
write(textures, {files});

const known = path.join(root, 'libraryFiles.json'), others = Object.fromEntries(Object.entries(read(known)).filter(([, local]) => !local.startsWith('/library/plants/')));
const plants = (await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(root, '../app/objects/models/plantList.ts'), 'utf8')))).default;
const plant = file => { others[plants.root + file] = '/library/plants/' + file };
for (const name of new Set([...plants.trees.flat(), ...plants.streetTrees, ...plants.roundStreetTrees, ...plants.conifers, ...plants.townShrubs, ...plants.yards, ...plants.shrubs, ...plants.taros, ...Object.values(plants.farm).flat(), ...plants.weeds, ...plants.pots, ...Object.values(plants.bank).flat().filter(name => name.startsWith('bank_')).map(name => 'bank/' + name)])) for (const level of name.startsWith('pots/') ? ['', '_mid'] : ['', '_mid', '_far']) {
	const file = `${name}${level}.glb`, b = fs.readFileSync(path.join(from, plants.root, file)); plant(file);
	for (const image of JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))).images ?? []) if (!image.uri.endsWith('_n.webp')) plant(path.posix.join(path.posix.dirname(file), image.uri));       // the map draws no normal maps for leaves
}
// furniture keeps its pictures beside the models (loadFurniture.ts): they get their lines by themselves too
for (const file of Object.keys(others).filter(f => f.includes('/furniture/') && f.endsWith('.glb'))) {
	const b = fs.readFileSync(path.join(from, file)), gltf = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
	for (const material of gltf.materials ?? []) {
		const texture = gltf.textures?.[material.pbrMetallicRoughness?.baseColorTexture?.index];
		const uri = gltf.images?.[texture?.extensions?.EXT_texture_webp?.source ?? texture?.source]?.uri;
		if (uri) { const picture = path.posix.join(path.posix.dirname(file), uri); others[picture] ??= '/library/' + path.posix.basename(picture); }
	}
}
if (new Set(Object.values(others)).size !== Object.keys(others).length) throw new Error('Two files of the library would have the same bundled copy');
write(known, others);
fs.rmSync(path.join(root, 'library'), {recursive: true, force: true}); fs.mkdirSync(path.join(root, 'library'));
for (const [file, local] of Object.entries(others)) { fs.mkdirSync(path.dirname(path.join(root, local)), {recursive: true}); fs.copyFileSync(path.join(from, file), path.join(root, local)); }

const list = JSON.parse(run('python3', [path.join(from, 'tools/r2/upload.py'), '--list', ref]));
write(path.join(here, 'library-list.json'), {ref, files: Object.fromEntries(Object.keys(list).filter(k => /^(base|styles\/(taiwan|modern))\//.test(k) && !k.endsWith('@phone')).sort().map(k => [k, list[k]]))});
console.log(Object.keys(files).length, 'textures,', Object.keys(others).length, 'other files, library of', ref.slice(0, 8));
