// Copy the models we use out of a meshmoor checkout. They are the fallback for when R2 cannot be reached, and give the sizes used for culling.
//   node tools/models.mjs ../meshmoor        writes src/resources/models/ and src/resources/models.json
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const from = process.argv[2], root = path.join(import.meta.dirname, '../src/resources'), S = 'styles/taiwan/lowpoly/', B = 'styles/modern/realistic/billboards/';
const models = {
	adColumn: 'street/ad_pillar', transmissionTower: 'street/transmission_tower', utilityPole: 'street/utility_pole', trafficLight: 'street/traffic_light', wire: 'street/wire', hydrant: 'street/hydrant', bench: 'street/bench_park',
	picnicTable: 'outdoor/picnic_table', busStop: 'street/bus_stop', memorial: 'street/stone_stele', sculpture: 'street/ring_sculpture', shrubbery: 'street/shrub_cluster',
	statueSmall: 'temple/stone_lion_small_mid', statueBig: 'temple/stone_lion_large_mid', trackedCrane: 'machines/crawler_crane', towerCrane: 'machines/tower_crane', betelPalm: 'nature/betel_palm_mid', banana: 'nature/banana_mid', bananaFar: 'nature/banana_far', flowerPot: 'nature/flower_pot_large_mid', windTurbine: 'machines/wind_turbine',
	steelFloorNet: 'construction/site_floor_net', steelFloorSlab: 'construction/site_floor_slab', steelFloorFrame: 'construction/site_floor_frame', steelTop: 'construction/site_top', siteFence: 'construction/site_fence',
	rice: 'nature/rice_patch_mid', riceFar: 'nature/rice_patch_far', acacia: 'nature/acacia_mid', acaciaFar: 'nature/acacia_far', riverRocks: 'nature/river_rocks_mid', riverRocksFar: 'nature/river_rocks_far', tetrapod: 'nature/tetrapod', seaRock: 'nature/sea_rock_mid', seaRockFar: 'nature/sea_rock_far', giantTaro: 'nature/giant_taro_mid', giantTaroFar: 'nature/giant_taro_far',
	scooter: 'vehicles/scooter', helmet: 'handheld/helmet',
	stoolRed: 'outdoor/stool_red', tableWood: 'outdoor/table_wood',
	streetLamp: 'street/street_lamp', transformerBox: 'street/transformer_box', mailboxPair: 'street/mailbox_pair', trafficCone: 'street/traffic_cone',
	// the buildings of shops, banks, stations ...: which place on the map gets which is in src/lib/game/shopKinds.ts
	storeFrontPlum: 'street/store_front_plum', storeFrontBrick: 'street/store_front_brick',
	drinkShop: 'shops/drink_shop', breakfastShop: 'shops/breakfast_shop', coffeeShop: 'shops/coffee_shop', fastFoodShop: 'shops/fast_food_shop',
	hotPotEatery: 'shops/hot_pot_eatery', retailShop: 'shops/retail_shop', supermarket: 'shops/supermarket', hypermarket: 'shops/hypermarket',
	gasStation: 'shops/gas_station', postOffice: 'civic/post_office', bank: 'civic/bank', trainStation: 'civic/train_station',
	metroEntrance: 'civic/metro_entrance', policeStation: 'civic/police_station', fireStation: 'civic/fire_station',
	doorPart: 'doors/door_wood_narrow', doorMap: 'doors/door_wood_wide',
	shoppingBag: 'handheld/shopping_bag',
	// the edge of quays (#915)
	bollard: 'styles/modern/realistic/street/bollard', tyreFender: 'styles/modern/realistic/street/tyre_fender',
	// swimming off the east reef (#1032): a whole path, another style
	greenTurtle: 'styles/taiwan/realistic/nature/green_turtle',
	// the temple of the island (#1033)
	...Object.fromEntries(Object.entries({templeCenser: 'incense_burner_mid', templeColumnLeft: 'dragon_column_left_mid', templeColumnRight: 'dragon_column_mid', templeLionMale: 'stone_lion_male_mid', templeLionFemale: 'stone_lion_female_mid', templeLantern: 'stone_lantern_mid'}).map(([name, file]) => [name, 'styles/taiwan/realistic/temple/' + file])),
	// the compound of the temple (#1188)
	...Object.fromEntries(Object.entries({templeHallPlinth: 'temple/hall_plinth', templeHallWall: 'temple/hall_wall', templeHallPortal: 'temple/hall_portal', templeHallColumn: 'temple/hall_round_column', templeHallBracket: 'temple/hall_eave_bracket', templeHallRoof: 'temple/hall_roof', templeGatePortal: 'temple_architecture/mountain_gate_portal', templeGateRoof: 'temple_architecture/mountain_gate_roof', templeWingWindow: 'temple_architecture/wing_window_wall', templeOfferingTable: 'furniture/offering_table', templeCushion: 'ritual/kneeling_cushion', templeStickCup: 'temple/fortune_stick_cup', templeMoonBlocks: 'temple/moon_blocks', templeIncenseStick: 'ritual/incense_stick', templeStatueGuanyin: 'temple/guanyin_statue', templeStatueDizang: 'statues/ksitigarbha_statue', templeStatueWenshu: 'statues/manjusri_statue', templeStatuePuxian: 'statues/samantabhadra_statue', templeLotusThrone: 'temple/lotus_throne'}).map(([name, file]) => [name, 'styles/taiwan/realistic/' + file])),
	// litter on the sidewalks (#740), from another style: whole paths
	...Object.fromEntries(['litter_bricks', 'litter_glass', 'litter_paper', 'trash_bags'].map(n => [n, 'styles/modern/realistic/street/' + n]))
};
// in the order of ShopSigns in shopSigns.ts; the library has numbers, not names
for (let i = 1; i <= 16; i++) { const n = String(i).padStart(2, '0'); models['shopSign' + n] = 'signs/shop_sign_' + n }
const shelves = JSON.parse(fs.readFileSync(path.join(from, S, 'index.json'))).categories, houses = shelves.house_parts.items, parts = {};      // townhouses, put together by src/app/objects/models/HouseModels.ts
const images = {treeTall: 'tree_broadleaf_tall', treeWide: 'tree_broadleaf_wide', treeCedar: 'cedar', treeBanyan: 'banyan'};
const out = {ref: execFileSync('git', ['-C', from, 'rev-parse', 'HEAD']).toString().trim(), models: {}, images: {}};
fs.rmSync(path.join(root, 'models'), {recursive: true, force: true}); fs.mkdirSync(path.join(root, 'models'), {recursive: true});
const copy = p => { fs.copyFileSync(path.join(from, p), path.join(root, 'models', path.basename(p))); return '/models/' + path.basename(p) };
for (const [name, p] of Object.entries(models)) {
	const file = (p.startsWith('styles/') ? '' : S) + p + '.glb', b = fs.readFileSync(path.join(from, file)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
	const box = j.meshes.flatMap(m => m.primitives).map(q => j.accessors[q.attributes.POSITION]);
	if (j.nodes.some(n => n.mesh !== undefined && (n.translation || n.rotation || n.scale || n.matrix))) console.warn(name, 'has moved nodes: check its size');
	const [shelf, item] = p.startsWith('styles/') ? [] : p.split('/'), around = Object.entries(shelves[shelf]?.items[item]?.sockets ?? {}).map(([to, at]) => [Object.keys(models).find(k => models[k] === to), at]).filter(([k]) => k);      // things to stand around it, by our names
	out.models[name] = {...(around.length && {sockets: Object.fromEntries(around)}), path: file, local: copy(file), min: [0, 1, 2].map(i => Math.min(...box.map(a => a.min[i]))), max: [0, 1, 2].map(i => Math.max(...box.map(a => a.max[i])))};
}
for (const [name, {file, sockets}] of Object.entries(houses)) parts[name] = {path: S + file, local: copy(S + file), sockets: sockets ?? {}};
fs.writeFileSync(path.join(root, 'houseParts.json'), JSON.stringify(parts, null, '\t') + '\n');
for (const [name, p] of Object.entries(images)) for (const [k, s] of [['Diffuse', '_c'], ['Normal', '_n']]) out.images[name + k] = {path: B + p + s + '.webp', local: copy(B + p + s + '.webp')};
fs.writeFileSync(path.join(root, 'models.json'), JSON.stringify(out, null, '\t') + '\n'); console.log(Object.keys(out.models).length, 'models');
