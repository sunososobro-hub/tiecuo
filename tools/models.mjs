// Copy the models we use out of a meshmoor checkout. They are the fallback for when R2 cannot be reached, and give the sizes used for culling.
//   node tools/models.mjs ../meshmoor        writes src/resources/models/ and src/resources/models.json
import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
const from = process.argv[2], root = path.join(import.meta.dirname, '../src/resources'), S = 'styles/taiwan/lowpoly/', B = 'styles/modern/realistic/billboards/';
const models = {
	adColumn: 'street/ad_pillar', transmissionTower: 'street/transmission_tower', utilityPole: 'street/utility_pole', plainPole: 'street/plain_pole', plainPoleTransformer: 'street/plain_pole_transformer', trafficLight: 'street/traffic_light', wire: 'street/wire', hydrant: 'street/hydrant', bench: 'street/bench_park',
	picnicTable: 'outdoor/picnic_table', busStop: 'street/bus_stop', memorial: 'street/stone_stele', sculpture: 'street/ring_sculpture', shrubbery: 'street/shrub_cluster',
	statueSmall: 'temple/stone_lion_small_mid', statueBig: 'temple/stone_lion_large_mid', trackedCrane: 'machines/crawler_crane', towerCrane: 'machines/tower_crane', flowerPot: 'nature/flower_pot_large_mid', windTurbine: 'machines/wind_turbine',
	steelFloorNet: 'construction/site_floor_net', steelFloorSlab: 'construction/site_floor_slab', steelFloorFrame: 'construction/site_floor_frame', steelTop: 'construction/site_top', siteFence: 'construction/site_fence',
	riverRocks: 'nature/river_rocks_mid', riverRocksFar: 'nature/river_rocks_far', tetrapod: 'nature/tetrapod', seaRock: 'nature/sea_rock_mid', seaRockFar: 'nature/sea_rock_far',
	scooter: 'vehicles/scooter', helmet: 'handheld/helmet',
	stoolRed: 'outdoor/stool_red', tableWood: 'outdoor/table_wood',
	streetLamp: 'street/street_lamp', transformerBox: 'street/transformer_box', mailboxPair: 'street/mailbox_pair', trafficCone: 'street/traffic_cone',
	// the buildings of shops, banks, stations ...: which place on the map gets which is in src/lib/game/shopKinds.ts
	storeFrontPlum: 'street/store_front_plum', storeFrontBrick: 'street/store_front_brick',
	drinkShop: 'shops/drink_shop', breakfastShop: 'shops/breakfast_shop', coffeeShop: 'shops/coffee_shop', fastFoodShop: 'shops/fast_food_shop',
	hotPotEatery: 'shops/hot_pot_eatery', retailShop: 'shops/retail_shop', supermarket: 'shops/supermarket', hypermarket: 'shops/hypermarket',
	gasStation: 'shops/gas_station', postOffice: 'civic/post_office', bank: 'civic/bank', trainStation: 'civic/train_station',
	metroEntrance: 'civic/metro_entrance', policeStation: 'civic/police_station', fireStation: 'civic/fire_station',
	// what becomes of them in the survival story (#1148): src/lib/game/story/town.ts
	supermarketLow: 'shops/supermarket_low', supermarketEmpty: 'shops/supermarket_empty', conveniencePlum: 'shops/convenience_plum', conveniencePlumLow: 'shops/convenience_plum_low', conveniencePlumEmpty: 'shops/convenience_plum_empty', convenienceBrick: 'shops/convenience_brick', convenienceBrickLow: 'shops/convenience_brick_low', convenienceBrickEmpty: 'shops/convenience_brick_empty', shopShutter: 'shops/shop_shutter', shopShutterPried: 'shops/shop_shutter_pried', shopNotice: 'shops/shop_notice', deliveryBox: 'vehicles/delivery_box', barricade: 'styles/modern/realistic/street/barricade',
	doorMap: 'doors/door_wood_wide',
	shoppingBag: 'handheld/shopping_bag',
	// the edge of quays (#915)
	bollard: 'styles/modern/realistic/street/bollard', tyreFender: 'styles/modern/realistic/street/tyre_fender',
	// swimming off the east reef (#1032): a whole path, another style
	greenTurtle: 'styles/taiwan/realistic/nature/green_turtle',
	// the fish of the garden under water (#1314)
	...Object.fromEntries(['Butterfly', 'Sergeant', 'Parrot', 'Idol'].map(n => ['fish' + n, 'styles/taiwan/realistic/nature/fish_' + n.toLowerCase()])),
	...Object.fromEntries(Object.entries({coralBranch: 'coral_branch', coralTable: 'coral_table', coralBrain: 'coral_brain', coralSoft: 'coral_soft', seagrass: 'seagrass', sargassum: 'sargassum'}).map(([name, file]) => [name, 'styles/taiwan/realistic/nature/' + file])),
	// the temple of the island (#1033)
	...Object.fromEntries(Object.entries({templeCenser: 'incense_burner_mid', templeColumnLeft: 'dragon_column_left_mid', templeColumnRight: 'dragon_column_mid', templeLionMale: 'stone_lion_male_mid', templeLionFemale: 'stone_lion_female_mid', templeLantern: 'stone_lantern_mid'}).map(([name, file]) => [name, 'styles/taiwan/realistic/temple/' + file])),
	// the town of the island (#1194)
	townColumn: 'temple/column_mid', townPot: 'nature/flower_pot_large_far', townCourtTree: 'nature/court_tree_mid', townPine: 'nature/pine_mid', townRoundTree: 'nature/tree_round_mid', townCherry: 'nature/cherry_tree_mid', townRail: 'outdoor/railing_mid', townBench: 'outdoor/bench_stone_mid', townLantern: 'lighting/lantern_temple_far', townHexLantern: 'lighting/hex_lantern_post_far', townRoundLantern: 'lighting/lantern_round_far',
	townStreetLantern: 'lighting/lantern_street_far', townShopLantern: 'lighting/lantern_shop_far', townPotStreet: 'nature/flower_pot_street_far', townPotShop: 'nature/flower_pot_shop_far', townHouseBrick: 'buildings/house_brick_old_mid', townStall: 'buildings/stall_old_mid', townStool: 'outdoor/stool_red_mid', townTable: 'outdoor/table_wood_mid', townBanyan: 'nature/banyan_far', townShopTea: 'buildings/shop_tea', townShopTeaTall: 'buildings/shop_tea_2f', townShopSweet: 'buildings/shop_sweet', townShopNoodle: 'buildings/shop_noodle', townShopNoodleTall: 'buildings/shop_noodle_2f', townShopFlower: 'buildings/shop_flower', townShopFlowerTall: 'buildings/shop_flower_2f', townShopGeneric: 'buildings/shop_generic', townShopBimo: 'buildings/shop_bimo', townShopJinzhi: 'buildings/shop_jinzhi',
	townPavilion: 'buildings/pavilion_mid', townRiverLantern: 'lighting/lantern_riverside_far', townTelescope: 'outdoor/telescope_coin', townBamboo: 'nature/bamboo_far', townPineFar: 'nature/pine_far', townRoundTreeFar: 'nature/tree_round_far', townLighthouse: 'temple/lighthouse', townFerry: 'vehicles/ferry_small', townMaitreya: 'figures/maitreya', townLionSmall: 'temple/stone_lion_small_mid',
	townCedar: 'nature/cedar', townBroadleaf: 'nature/broadleaf', townFern: 'nature/fern', townArhatStaff: 'figures/arhat_stand_staff_broom', townArhatBowl: 'figures/arhat_stand_bowl_up', townArhatRaft: 'figures/arhat_stand_raft', townArhatPagoda: 'figures/arhat_stand_pagoda', townArhatEar: 'figures/arhat_sit_side_earpick', townArhatOpen: 'figures/arhat_sit_lotus_open_hands', townArhatLeaf: 'figures/arhat_sit_banana_leaf', townArhatChin: 'figures/arhat_sit_chin_hand', townArhatTiger: 'figures/arhat_sit_tiger_head',
	puppetHero: 'festival/puppet_hero_far', puppetRival: 'festival/puppet_rival_far', puppetElder: 'festival/puppet_elder_far',
	broom: 'handheld/broom', umbrella: 'handheld/umbrella', hawk: 'animals/hawk', dolphin: 'animals/dolphin',
	templeFurnace: 'styles/taiwan/realistic/temple/jinlu_furnace_mid', templeSlab: 'styles/taiwan/realistic/temple/carved_dragon_slab_mid', templeRidgeDragons: 'styles/taiwan/realistic/temple/ridge_dragons_mid',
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
