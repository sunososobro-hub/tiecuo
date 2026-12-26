// Copy the flat textures we use out of a meshmoor checkout. They are the fallback for when R2 cannot be reached.
//   node tools/library_textures.mjs ../meshmoor && python3 tools/textures.py
// src/resources/libraryTextures.json says which file there each one is; its ref is set to the checkout's commit
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const from = process.argv[2], root = path.join(import.meta.dirname, '../src/resources'), list = path.join(root, 'libraryTextures.json');
const {files} = JSON.parse(fs.readFileSync(list));
for (const [local, file] of Object.entries(files)) fs.copyFileSync(path.join(from, file), path.join(root, local));
const ref = execFileSync('git', ['-C', from, 'rev-parse', 'HEAD']).toString().trim();
fs.writeFileSync(list, JSON.stringify({ref, files}, null, '\t') + '\n'); console.log(Object.keys(files).length, 'textures');
