// Copy the models we use out of a meshmoor checkout. They are the fallback for when R2 cannot be reached, and give the sizes used for culling.
//   node tools/models.mjs ../meshmoor        writes src/resources/models/ and src/resources/models.json
//   node tools/models.mjs ../meshmoor drinkShop bank        only these (and drops what is no longer in the table): the rest must stay the same file as R2 has at games/tiecuo/version.json
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const [,, from, ...only] = process.argv, root = path.join(import.meta.dirname, '../src/resources'), S = 'styles/taiwan/lowpoly/', B = 'styles/modern/realistic/billboards/';
const models = {
	adColumn: 'street/ad_pillar', transmissionTower: 'street/transmission_tower', utilityPole: 'street/utility_pole', trafficLight: 'street/traffic_light', wire: 'street/wire', hydrant: 'street/hydrant', bench: 'street/bench_park',
	picnicTable: 'outdoor/picnic_table', busStop: 'street/bus_stop', memorial: 'street/stone_stele', sculpture: 'street/ring_sculpture', shrubbery: 'street/shrub_cluster',
	statueSmall: 'temple/stone_lion_small_mid', statueBig: 'temple/stone_lion_large_mid', trackedCrane: 'machines/crawler_crane', towerCrane: 'machines/tower_crane', betelPalm: 'nature/betel_palm_mid', banana: 'nature/banana_mid', bananaFar: 'nature/banana_far', flowerPot: 'nature/flower_pot_large_mid', windTurbine: 'machines/wind_turbine',
	scooter: 'vehicles/scooter', helmet: 'handheld/helmet',
	stoolRed: 'outdoor/stool_red', tableWood: 'outdoor/table_wood',
	// the buildings of shops, banks, stations ...: which place on the map gets which is in src/lib/game/shopKinds.ts
	storeFrontAGemini: 'street/store_front_a-gemini', storeFrontBGemini: 'street/store_front_b-gemini',
	drinkShop: 'shops/drink_shop', breakfastShop: 'shops/breakfast_shop', coffeeShop: 'shops/coffee_shop', fastFoodShop: 'shops/fast_food_shop',
	hotPotEatery: 'shops/hot_pot_eatery', retailShop: 'shops/retail_shop', supermarket: 'shops/supermarket', hypermarket: 'shops/hypermarket',
	gasStation: 'shops/gas_station', postOffice: 'civic/post_office', bank: 'civic/bank', trainStation: 'civic/train_station',
	metroEntrance: 'civic/metro_entrance', policeStation: 'civic/police_station', fireStation: 'civic/fire_station',
	doorPart: 'doors/door_wood_narrow', doorMap: 'doors/door_wood_wide'
};
// in the order of ShopSigns in shopSigns.ts; the library has numbers, not names
for (let i = 1; i <= 16; i++) { const n = String(i).padStart(2, '0'); models['shopSign' + n] = 'signs/shop_sign_' + n }
const shelves = JSON.parse(fs.readFileSync(path.join(from, S, 'index.json'))).categories, houses = shelves.house_parts.items, parts = {};      // townhouses, put together by src/app/objects/models/HouseModels.ts
const images = {treeTall: 'tree_broadleaf_tall', treeWide: 'tree_broadleaf_wide', treeCedar: 'cedar', treeBanyan: 'banyan'};
const out = {ref: execFileSync('git', ['-C', from, 'rev-parse', 'HEAD']).toString().trim(), models: {}, images: {}};
const old = JSON.parse(fs.readFileSync(path.join(root, 'models.json')));
if (!only.length) fs.rmSync(path.join(root, 'models'), {recursive: true, force: true}); fs.mkdirSync(path.join(root, 'models'), {recursive: true});
const copy = p => { fs.copyFileSync(path.join(from, p), path.join(root, 'models', path.basename(p))); return '/models/' + path.basename(p) };
for (const [name, p] of Object.entries(models)) {
	if (only.length && !only.includes(name)) { out.models[name] = old.models[name]; continue }
	const file = S + p + '.glb', b = fs.readFileSync(path.join(from, file)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
	const box = j.meshes.flatMap(m => m.primitives).map(q => j.accessors[q.attributes.POSITION]);
	if (j.nodes.some(n => n.mesh !== undefined && (n.translation || n.rotation || n.scale || n.matrix))) console.warn(name, 'has moved nodes: check its size');
	const [shelf, item] = p.split('/'), around = Object.entries(shelves[shelf]?.items[item]?.sockets ?? {}).map(([to, at]) => [Object.keys(models).find(k => models[k] === to), at]).filter(([k]) => k);      // things to stand around it, by our names
	out.models[name] = {...(around.length && {sockets: Object.fromEntries(around)}), path: file, local: copy(file), min: [0, 1, 2].map(i => Math.min(...box.map(a => a.min[i]))), max: [0, 1, 2].map(i => Math.max(...box.map(a => a.max[i])))};
}
if (only.length) { Object.assign(out, {ref: old.ref, images: old.images}); for (const [name, {local}] of Object.entries(old.models)) if (!models[name]) fs.rmSync(path.join(root, local), {force: true}) } else {
for (const [name, {file, sockets}] of Object.entries(houses)) parts[name] = {path: S + file, local: copy(S + file), sockets: sockets ?? {}};
fs.writeFileSync(path.join(root, 'houseParts.json'), JSON.stringify(parts, null, '\t') + '\n');
for (const [name, p] of Object.entries(images)) for (const [k, s] of [['Diffuse', '_c'], ['Normal', '_n']]) out.images[name + k] = {path: B + p + s + '.webp', local: copy(B + p + s + '.webp')};
}
fs.writeFileSync(path.join(root, 'models.json'), JSON.stringify(out, null, '\t') + '\n'); console.log(Object.keys(out.models).length, 'models');
