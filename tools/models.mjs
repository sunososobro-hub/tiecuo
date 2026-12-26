// Copy the models we use out of a meshmoor checkout. They are the fallback for when R2 cannot be reached, and give the sizes used for culling.
//   node tools/models.mjs ../meshmoor        writes src/resources/models/ and src/resources/models.json
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const from = process.argv[2], root = path.join(import.meta.dirname, '../src/resources'), S = 'styles/taiwan/lowpoly/', B = 'styles/modern/realistic/billboards/';
const models = {
	adColumn: 'street/ad_pillar', transmissionTower: 'street/transmission_tower', utilityPole: 'street/utility_pole', trafficLight: 'street/traffic_light', wire: 'street/wire', hydrant: 'street/hydrant', bench: 'street/bench_park',
	picnicTable: 'outdoor/picnic_table', busStop: 'street/bus_stop', memorial: 'street/stone_stele', sculpture: 'street/ring_sculpture', shrubbery: 'street/shrub_cluster',
	statueSmall: 'temple/stone_lion_small_mid', statueBig: 'temple/stone_lion_large_mid', trackedCrane: 'machines/crawler_crane', towerCrane: 'machines/tower_crane', betelPalm: 'nature/betel_palm_mid', banana: 'nature/banana_mid', bananaFar: 'nature/banana_far', flowerPot: 'nature/flower_pot_large_mid', windTurbine: 'machines/wind_turbine',
	scooter: 'vehicles/scooter',
	storeFrontA: 'street/store_front_a', storeFrontB: 'street/store_front_b', storeShell: 'street/store_shell',
	storeFrontAGemini: 'street/store_front_a-gemini', storeFrontBGemini: 'street/store_front_b-gemini'
};
const houses = JSON.parse(fs.readFileSync(path.join(from, S, 'index.json'))).categories.house_parts.items, parts = {};      // townhouses, put together by src/app/objects/models/HouseModels.ts
const images = {treeTall: 'tree_broadleaf_tall', treeWide: 'tree_broadleaf_wide', treeCedar: 'cedar', treeBanyan: 'banyan'};
const out = {ref: execFileSync('git', ['-C', from, 'rev-parse', 'HEAD']).toString().trim(), models: {}, images: {}};
const kept = {};      // our own copy of a model the checkout does not hold (yet): it stays as it is
const before = JSON.parse(fs.readFileSync(path.join(root, 'models.json'))).models;
for (const [name, p] of Object.entries(models)) if (!fs.existsSync(path.join(from, S + p + '.glb'))) { console.warn(name, 'is not in the checkout: kept as it is'); kept[name] = {entry: before[name], data: fs.readFileSync(path.join(root, before[name].local))}; }
fs.rmSync(path.join(root, 'models'), {recursive: true, force: true}); fs.mkdirSync(path.join(root, 'models'), {recursive: true});
const copy = p => { fs.copyFileSync(path.join(from, p), path.join(root, 'models', path.basename(p))); return '/models/' + path.basename(p) };
for (const [name, p] of Object.entries(models)) {
	if (kept[name]) { out.models[name] = kept[name].entry; fs.writeFileSync(path.join(root, kept[name].entry.local), kept[name].data); continue; }
	const file = S + p + '.glb', b = fs.readFileSync(path.join(from, file)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
	const box = j.meshes.flatMap(m => m.primitives).map(q => j.accessors[q.attributes.POSITION]);
	if (j.nodes.some(n => n.mesh !== undefined && (n.translation || n.rotation || n.scale || n.matrix))) console.warn(name, 'has moved nodes: check its size');
	out.models[name] = {path: file, local: copy(file), min: [0, 1, 2].map(i => Math.min(...box.map(a => a.min[i]))), max: [0, 1, 2].map(i => Math.max(...box.map(a => a.max[i])))};
}
for (const [name, {file, sockets}] of Object.entries(houses)) parts[name] = {path: S + file, local: copy(S + file), sockets: sockets ?? {}};
fs.writeFileSync(path.join(root, 'houseParts.json'), JSON.stringify(parts, null, '\t') + '\n');
for (const [name, p] of Object.entries(images)) for (const [k, s] of [['Diffuse', '_c'], ['Normal', '_n']]) out.images[name + k] = {path: B + p + s + '.webp', local: copy(B + p + s + '.webp')};
fs.writeFileSync(path.join(root, 'models.json'), JSON.stringify(out, null, '\t') + '\n'); console.log(Object.keys(out.models).length, 'models');
