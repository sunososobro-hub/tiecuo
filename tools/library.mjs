// Bring everything this game takes from the model library up to date with a meshmoor checkout, in one go:
//   node tools/library.mjs ../meshmoor [--no-models] && python3 tools/textures.py
//   1. tools/models.mjs            models, house parts and tree pictures, with their sizes
//   2. libraryTextures.json        flat textures: our file -> its place in the library
//   3. libraryFiles.json           files the code asks for by path: place in the library -> our copy. To use another file, add its line here first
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
write(textures, {ref, files});

const others = read(path.join(root, 'libraryFiles.json'));
fs.rmSync(path.join(root, 'library'), {recursive: true, force: true}); fs.mkdirSync(path.join(root, 'library'));
for (const [file, local] of Object.entries(others)) fs.copyFileSync(path.join(from, file), path.join(root, local));

const list = JSON.parse(run('python3', [path.join(from, 'tools/r2/upload.py'), '--list', ref]));
write(path.join(here, 'library-list.json'), {ref, files: Object.fromEntries(Object.keys(list).filter(k => /^(base|styles\/(taiwan|modern))\//.test(k) && !k.endsWith('@phone')).sort().map(k => [k, list[k]]))});
console.log(Object.keys(files).length, 'textures,', Object.keys(others).length, 'other files, library of', ref.slice(0, 8));
