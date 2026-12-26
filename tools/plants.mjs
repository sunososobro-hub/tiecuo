// Bundle the files of src/app/objects/models/plantList.ts, taken from the very commit it names: used only when R2 is down.
//   node tools/plants.mjs ../meshmoor        run again after changing the list
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const from = process.argv[2], root = path.join(import.meta.dirname, '..'), out = path.join(root, 'src/resources/models/plants');
const list = (await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(root, 'src/app/objects/models/plantList.ts'), 'utf8')))).default;
const read = p => execFileSync('git', ['-C', from, 'show', `${list.ref}:${p}`], {maxBuffer: 1e8});
const names = new Set([...list.trees.flat(), ...list.shrubs, ...list.weeds, ...list.pots]), files = new Set();
const take = file => { const b = read(list.root + file); files.add(file); for (const image of JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))).images ?? []) files.add(path.posix.join(path.posix.dirname(file), image.uri)) };
for (const name of names) for (const level of name.startsWith('pots/') ? ['', '_mid'] : ['', '_mid', '_far']) {
	take(`${name}${level}.glb`);
}
for (const kinds of Object.values(list.bank)) for (const file of Object.values(kinds).flat()) take(`${file}.glb`);
fs.rmSync(out, {recursive: true, force: true});
for (const file of files) if (!file.endsWith('forest_n.webp')) {          // the map draws no normal maps for leaves
	fs.mkdirSync(path.dirname(path.join(out, file)), {recursive: true}); fs.writeFileSync(path.join(out, file), read(list.root + file));
}
console.log(files.size, 'files');
