// A made-up street to walk through, built only from meshmoor parts on R2 (always the newest version). No real place, no real house.
// Every house is a list of parts; where they attach comes from `sockets` in meshmoor's index.json. Everything is merged per material, so it is a few dozen draw calls.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Sky} from 'three/addons/objects/Sky.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {planInterior, floorAt} from './interior.js';
import {createGrass} from './grass.js';
import {createCrowd, createHands, WOUND} from './people.js';
import {BLOW, WEAPONS, createFighter, loot, stash, take} from './melee.js';
import {blowSounds, createStreetSounds} from './sounds.js';
import {createStory, lineFor} from './story.js';

const LIBRARY = 'https://models.jovenven.com/', SHELF = 'styles/taiwan/lowpoly/', FURNITURE = 'styles/modern/realistic/', TILE = 'base/textures/surface/wall_tile_1024_', TILE_SIZE = .96, TEXTURE_SIZE = 1.6;
const HALF = 2.25, DEPTH = 12, GROUND = 3.6, FLOOR = 3.3, ARCADE = 3.2, CURB = .15, ROAD = 9;      // sizes of the house parts, metres
const EYE = 1.62, BODY = .24, STEP = .5, WALK = 3.2, RUN = 6.5, FLY = 9, FLY_FAST = 26, GRAVITY = 14, BOUNDS = {x: 60, z: 60, y: 70};

const $ = id => document.getElementById(id), phone = matchMedia('(pointer:coarse)').matches;
const load = Partmoor.createLoading({title: '《__GAME_NAME__》', first: 'list', text: {slow: '網路有點慢，再等一下…', fail: '載入失敗，可能是網路斷了。', reload: '重新整理'}, steps: {
	list: {at: .05, next: .15, sec: 2, msg: '讀零件清單…'}, parts: {at: .15, next: .7, sec: 5, msg: '下載零件…'}, build: {at: .75, next: .97, sec: 3, msg: '蓋房子…'}}});

const FRONT = {w: 'front_wide', t: 'front_two', b: 'front_balcony'};
const WALL = ['#e9e4da', '#d8c8ae', '#ddbfb2', '#bfc1be', '#e6dbb4', '#c9b7a0', '#b98d78', '#cfd6d2'], TIN = ['#4f7fa8', '#5b8f78', '#a65a4a', '#b9c0c4'];
const ROLL = ['#cdd0cf', '#d8d2c0', '#a9b7b9', '#7f9c8f', '#c4bca8'], CAGE = ['#dcdedb', '#8a9a94', '#c9c4b5'];
// one house: its upper floors from the bottom up, and what stands on the roof
const NORTH = [['wt', 'tin'], ['bww', 'tank'], ['tw', 'room'], ['wbw', 'tin'], ['w', 'tin'], ['tbt', 'room'], ['ww', 'tank'], ['bt', 'tin'], ['twt', 'tin']];
const SOUTH = [['bw', 'room'], ['w', 'tank'], ['tt', 'tin'], ['wtw', 'tank'], ['bb', 'tin'], ['w', 'room'], ['twb', 'tin'], ['wt', 'tin'], ['bw', 'tank']];
const SHUTTERS = ['shutter', 'shutter_half', 'shutter', 'shutter_dented', 'shutter', 'shutter', 'shutter_half', 'shutter', 'shutter'];
// who is on the street: the other nine survivors and the first of the dead. Arcades run along z = -6 and z = 6; yaw 0 looks towards +z
// `home` is their own house: 0 to 8 on the north side, 9 to 17 on the south side. careful: mask, gloves, bags, distance; the others do not mind
const CAST = [
	{seed: 11, x: -11.6, z: -5.6, yaw: -1.3, home: 1, friend: 1}, {seed: 24, x: -12.9, z: -5.9, yaw: 1.3, home: 2, friend: 0}, {seed: 3, x: -4.6, z: -6, yaw: 0, home: 3, walk: [[1, -6], [-9, -6]], careful: true},
	{seed: 42, x: 4.8, z: -5.7, yaw: .4, home: 5, wound: WOUND.cut, arm: 'R', lines: 'cut'}, {seed: 58, x: 9.2, z: -6.1, yaw: -.5, home: 7, walk: [[14, -6.1], [6, -6.1]], careful: true}, {seed: 67, x: -10.4, z: 5.8, yaw: 1.5, home: 10, friend: 6},
	{seed: 71, x: -8.9, z: 5.7, yaw: -1.6, home: 11, friend: 5}, {seed: 85, x: 1.5, z: 6, yaw: 3.1, home: 13, walk: [[-4, 6], [5, 6]], careful: true}, {seed: 96, x: -20.8, z: 5.8, yaw: 1.5, home: 16, walk: [[10.4, 5.9], [13.6, 5.9]], away: true, lines: 'returnee'}];
const DEAD = [{seed: 105, x: 27, z: 1.2, yaw: -1.6, dead: true, away: true}, {seed: 113, x: 29.5, z: -1.8, yaw: -1.4, dead: true, away: true}, {seed: 128, x: 31, z: .4, yaw: -1.7, dead: true, away: true},
	...[141, 157].map((seed, i) => ({seed, x: 30 + i * 2, z: -2.6, yaw: -1.6, dead: true, away: true, post: [18 - i * 2.5, -5.8]}))], RETURNEE = 8;      // `post`: these two stand before the army post
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = list => list[Math.floor(random() * list.length)];

async function main() {
	load.step('list');
	const {files} = await fetch(LIBRARY + 'v/main.json').then(r => { if (!r.ok) throw new Error('list ' + r.status); return r.json(); });
	const url = path => { if (!files[path]) throw new Error('not in the library: ' + path); return LIBRARY + 'o/' + files[path]; };
	const index = await fetch(url(SHELF + 'index.json')).then(r => r.json()), items = Object.assign({}, ...Object.values(index.categories).map(c => c.items));

	load.step('parts');
	const names = [...Object.keys(index.categories.house_parts.items), 'utility_pole', 'wire', 'scooter'], loader = new GLTFLoader(), textures = new THREE.TextureLoader(), models = {};
	// 自己寫 loading count：partmoor 的 loading 沒有計數
	let loaded = 0;
	const count = () => { const line = document.querySelector('.pm-load:not(.err) .m'); if (line) line.textContent = `下載零件… ${loaded}/${names.length}`; };
	count();
	const [tileColor, tileNormal] = (await Promise.all([
		Promise.all(['c', 'n'].map(k => textures.loadAsync(url(TILE + k + '.webp')))),
		...names.map(async n => { models[n] = flatten((await loader.loadAsync(url(SHELF + items[n].file))).scene); loaded++; count(); })
	]))[0];
	for (const t of [tileColor, tileNormal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1 / TILE_SIZE); t.anisotropy = 8; }
	tileColor.colorSpace = THREE.SRGBColorSpace;

	load.step('build');
	await new Promise(r => setTimeout(r, 30));
	const scene = new THREE.Scene(), renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'high-performance'});
	renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .82;

	const piles = new Map(), walls = [], houses = [], furniture = new Map(), shutters = [];
	const maps = new Map();
	const map = (path, kind) => { if (!maps.has(path + kind)) { const t = textures.load(url(`base/textures/${path}_1024_${kind}.webp`), () => window.street && (renderer.shadowMap.needsUpdate = true)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace; maps.set(path + kind, t); } return maps.get(path + kind); };
	/** Walls and floors inside; the texture runs on in metres from box to box */
	function paint({color, texture}, geometry) {
		const key = 'paint' + color + texture, {position, normal, uv} = geometry.attributes;
		for (let i = 0; i < position.count; i++) {
			const flat = Math.abs(normal.getY(i)) > .5, side = Math.abs(normal.getX(i)) > .5;
			uv.setXY(i, (side ? position.getZ(i) : position.getX(i)) / TEXTURE_SIZE, (flat ? position.getZ(i) : position.getY(i)) / TEXTURE_SIZE);
		}
		if (!piles.has(key)) piles.set(key, {material: new THREE.MeshStandardMaterial({color, map: map(texture, 'c'), normalMap: map(texture, 'n'), roughness: .85}), list: []});
		piles.get(key).list.push(geometry);
	}
	/** One roll-up door per house, each its own mesh so it can be opened and closed */
	function shutter(base, h, solid) {
		const name = h.shutter === 'shutter_dented' ? h.shutter : 'shutter', group = new THREE.Group(), door = new THREE.Group();
		for (const {name: kind, material, geometry} of models[name]) {
			const m = material.clone(); if (kind.startsWith('tint')) m.color.set(h.roll); m.vertexColors = true;
			const mesh = new THREE.Mesh(geometry, m); mesh.castShadow = mesh.receiveShadow = true; door.add(mesh);
		}
		group.applyMatrix4(base.clone().multiply(pose(sockets('arcade', 'shutter')[0]))); group.add(door); scene.add(group);
		solid(-1.85, -ARCADE - .2, 1.85, -ARCADE - .02, 0, GROUND - .7);
		const p = new THREE.Vector3(0, 0, 0).applyMatrix4(group.matrix.compose(group.position, group.quaternion, group.scale));
		const item = {door, wall: walls[walls.length - 1], x: p.x, z: p.z, open: false};
		shutters.push(item); setShutter(item, h.open);
	}
	function setShutter(s, open) { s.open = s.wall.off = open; s.door.scale.y = open ? .1 : 1; s.door.position.y = open ? 2.75 * .9 : 0; renderer.shadowMap.needsUpdate = true; }
	/** Parts are only collected here; `finish` merges them */
	function put(name, matrix, tint) {
		for (const {name: kind, material, geometry} of models[name]) {
			const tinted = kind.startsWith('tint'), tiled = tinted && !!items[name].tint_texture, key = tinted ? `${tint}|${tiled}` : `${material.name}|${material.color.getHexString()}|${material.roughness}|${material.metalness}`;
			if (!piles.has(key)) {
				const m = new THREE.MeshStandardMaterial({color: tinted ? tint : material.color, roughness: tiled ? .55 : material.roughness, metalness: material.metalness, vertexColors: true, side: material.side});
				if (tiled) Object.assign(m, {map: tileColor, normalMap: tileNormal});
				piles.set(key, {material: m, list: []});
			}
			piles.get(key).list.push(geometry.clone().applyMatrix4(matrix));
		}
	}
	const pose = ([x, y, z, turn = 0]) => new THREE.Matrix4().makeRotationY(turn * Math.PI / 180).setPosition(x, y, z);
	const sockets = (part, kind) => items[part].sockets?.[kind] ?? [], add = ([a, b, c, r], [x, y, z, q]) => [a + x, b + y, c + z, q ?? r];

	function house(x, z, back, h) {
		const base = pose([x, 0, z, back ? 180 : 0]), at = (name, p, tint) => put(name, base.clone().multiply(pose(p)), tint), sign = back ? -1 : 1;
		/** a solid box in house coordinates */
		const solid = (x0, z0, x1, z1, y0, y1) => { const X = [x + sign * x0, x + sign * x1].sort((a, b) => a - b), Z = [z + sign * z0, z + sign * z1].sort((a, b) => a - b); walls.push({x0: X[0], x1: X[1], z0: Z[0], z1: Z[1], y0, y1}); };
		at('arcade', [0, 0, 0], h.wall);
		// the inside: its own for every house
		const plan = planInterior(h.floors, h.seed, h.shop);
		stash(plan.rooms, h.seed);
		for (const b of plan.boxes) paint(b, new THREE.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0).translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).applyMatrix4(base));
		for (const w of plan.solids) solid(w.x0, w.z0, w.x1, w.z1, w.y0, w.y1);
		for (const o of [...plan.items, ...plan.lamps]) { if (!furniture.has(o.model)) furniture.set(o.model, []); furniture.get(o.model).push(base.clone().multiply(pose([o.x, o.y, o.z, o.turn]))); }
		at('window_half', [-1.1, 1, -DEPTH, 180]);
		shutter(base, h, solid);

		for (const s of [-1, 1]) { solid(s * 1.93, -.5, s * HALF, 0, 0, GROUND); solid(s * 1.85, -ARCADE - .2, s * HALF, -ARCADE, 0, GROUND); }
		let y = GROUND;
		for (const f of h.floors) {
			const o = [0, y, 0], front = FRONT[f], caged = random() < .5; at('shell', o); at(front, o, h.wall);
			for (const kind of ['window_wide', 'window_half', 'door_balcony']) for (const s of sockets(front, kind)) { at(kind, add(o, s)); if (caged && kind !== 'door_balcony') at(kind === 'window_wide' ? 'grille_wide' : 'grille_half', add(o, s), h.cage); }
			if (!(caged && f === 't') && random() < .7) at(f !== 'b' && random() < .3 ? 'ac_window' : 'ac_split', add(o, sockets(front, 'ac')[0]));
			for (const kind of ['window_half', 'window_bath', 'ac']) for (const s of sockets('shell', kind)) if (kind !== 'ac' || random() < .6) at(kind === 'ac' ? 'ac_split' : kind, add(o, s));
			y += FLOOR;
		}
		const o = [0, y, 0], top = y + 1.06; at('roof_flat', o, h.wall); solid(-HALF, -.17, HALF, 0, y, top); solid(-HALF, -DEPTH, HALF, -DEPTH + .17, y, top); for (const s of [-1, 1]) solid(s * (HALF - .17), -DEPTH, s * HALF, 0, y, top);
		if (h.top === 'tin') at('roof_tin', o, h.tin);
		else {
			const s = add(o, sockets('roof_flat', 'stair_house')[0]); at('stair_house', s, '#d9d4c6'); at('window_bath', add(s, sockets('stair_house', 'window_bath')[0])); solid(-1.4, -11.8, 1.4, -8.6, y, y + 2.5);
			if (h.top === 'room') { at('tin_room', [0, y, -3], h.tin); solid(-2.1, -8.2, 2.1, -3, y, y + 2.8); at('water_tank', add(s, sockets('stair_house', 'water_tank')[0])); }
			else { at('water_tank', [-1.2, y, -4.4]); at('water_tank_flat', [.9, y, -4.4]); solid(-1.8, -5, 1.95, -3.8, y, y + 2.4); }
		}
		houses.push({x0: x - HALF, x1: x + HALF, z0: Math.min(z, z - sign * DEPTH), z1: Math.max(z, z - sign * DEPTH), curb: z + sign * .12, roof: y, x, z, sign, plan});
	}
	let i = 0;
	for (const [plan, z, back] of [[NORTH, -ROAD / 2, false], [SOUTH, ROAD / 2, true]]) for (const [k, [floors, top]] of plan.entries()) {
		house((k - 4) * HALF * 2, z, back, {floors, top, wall: WALL[(i * 3 + (back ? 2 : 0)) % WALL.length], tin: TIN[(i + (back ? 1 : 0)) % TIN.length], roll: pick(ROLL), cage: pick(CAGE), shutter: SHUTTERS[(k + (back ? 4 : 0)) % SHUTTERS.length], seed: i * 7919 + 31, open: (!back && k === 1) || random() < .5,
			shop: back ? undefined : {3: '派出所', 8: '營區'}[k]}); i++;      // one police station and one army post: the only guns on the street
	}
	const poleZ = -ROAD / 2 + 1.4;
	for (const x of [-15.75, 2.25, 20.25]) { put('utility_pole', pose([x, 0, poleZ, 90])); walls.push({x0: x - .2, x1: x + .2, z0: poleZ - .2, z1: poleZ + .2, y0: 0, y1: 10}); }
	for (const x of [-6.75, 11.25]) for (const [y, z] of [[9.01, -1], [9.01, -.5], [9.01, .5], [9.01, 1], [6.6, .1], [6.3, .1]]) put('wire', pose([x, y, poleZ + z]).multiply(new THREE.Matrix4().makeScale(18 / 50, .28, 1)));
	for (const [x, z, r] of [[-7.2, -3.3, 175], [-6.3, -3.35, 183], [-5.5, -3.3, 170], [6.6, -3.3, 178], [7.4, -3.4, 186], [-2.5, 3.3, 5], [-1.6, 3.35, -6], [10.4, 3.3, 3]]) put('scooter', pose([x, 0, z, r]));
	for (const {material, list} of piles.values()) { const m = new THREE.Mesh(mergeGeometries(list), material); m.castShadow = m.receiveShadow = true; scene.add(m); list.forEach(g => g.dispose()); }

	const flat = (w, d, y, material) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material); m.position.y = y; m.receiveShadow = true; scene.add(m); };
	const ground = groundLayers(map);
	flat(42, ROAD, .005, ground.road(new THREE.MeshStandardMaterial({map: asphalt(renderer), roughness: .95}))); flat(500, 500, -.02, ground.land(new THREE.MeshStandardMaterial({roughness: 1})));
	scene.add(ground.blades.mesh);
	light(scene, renderer);

	// ---- moving around
	const camera = new THREE.PerspectiveCamera(66, 1, .08, 500), me = {x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fly: false, fall: 0, eye: EYE}, lift = {up: false, down: false};
	const input = Partmoor.createInput($('view'), {
		onLook(dx, dy) { me.yaw -= dx; me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - dy)); }, onTouch() { document.body.classList.add('touch'); hint(); }
	});
	const PLACES = [      // name, x, height of the feet, z, yaw, pitch, flying
		['街上', -17, 0, 1.4, -1.5, .14, false], ['騎樓', -12.6, CURB, -6.1, -1.57, 0, false], ['屋子裡', -13.5, CURB, -8.4, -.12, -.12, false], ['二樓', -13.2, GROUND, -9, .25, -.3, false], ['頂樓', -12.1, GROUND + 3 * FLOOR, -6.2, -1.75, -.2, false], ['空中', -27, 23.4, 27, -.78, -.6, true]];
	const setFly = on => { me.fly = on; me.fall = 0; $('fly').setAttribute('aria-pressed', on); document.body.classList.toggle('fly', on); hint(); status(); };
	function go([, x, y, z, yaw, pitch, fly]) { Object.assign(me, {x, y, z, yaw, pitch}); setFly(fly); }
	function status() { const place = me.fly ? '空中' : me.y > 9 ? '頂樓' : Math.abs(me.z) <= ROAD / 2 ? '街上' : Math.abs(me.z) < ROAD / 2 + 3 ? '騎樓' : '屋子裡', text = `${me.fly ? '飛行' : '步行'} · ${place}`; if ($('status').textContent !== text) $('status').textContent = text; }
	function hint() { $('hint').hidden = false; $('hint').textContent = input.isTouch || phone ? '左邊拖著走，右邊拖著看。往前走，騎樓的鐵門走近了點「鐵門」開。殭屍靠近點「打」，屋裡有武器點「撿」' + (me.fly ? '，▲▼ 升降' : '') : '點畫面鎖定滑鼠看四周，WASD 走。往前走，左邊騎樓的鐵門走近按 E 開門。點一下或 J 打，屋裡按 G 撿武器，Shift 加速，H 看手，F 切換飛行，M 靜音' + (me.fly ? '，空白上升，Q 下降' : ''); clearTimeout(hint.timer); hint.timer = setTimeout(() => { $('hint').hidden = true; }, hint.seen ? 7000 : 14000); hint.seen = true; }
	for (const p of PLACES) { const b = document.createElement('button'); b.textContent = p[0]; b.onclick = () => { go(p); b.blur(); }; $('places').append(b); }
	{ const b = document.createElement('button'); b.id = 'fly'; b.textContent = '飛行'; b.onclick = () => { setFly(!me.fly); b.blur(); }; $('places').append(b); }
	for (const k of ['up', 'down']) { const b = $(k); b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); lift[k] = true; }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { lift[k] = false; }; b.oncontextmenu = e => e.preventDefault(); }
	addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey) setFly(!me.fly); if (e.code === 'KeyE' && !e.repeat) toggleShutter(); if (e.code === 'KeyH' && !e.repeat) raiseHands(); });
	function toggleShutter() {
		const s = shutters.filter(s => Math.hypot(s.x - me.x, s.z - me.z) < 3 && me.y < 1).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
		if (s && !(s.open && Math.abs(me.z - s.z) < .4 && Math.abs(me.x - s.x) < 2)) setShutter(s, !s.open);      // never closed on top of the player
	}
	{ const b = document.createElement('button'); b.textContent = '鐵門'; b.onclick = () => { toggleShutter(); b.blur(); }; $('places').append(b); }

	// ---- people, and the player's own hands
	let crowd = null, hands = null;
	const say = text => { $('say').textContent = text; $('say').hidden = false; clearTimeout(say.timer); say.timer = setTimeout(() => { $('say').hidden = true; }, 6000); };
	function bitten() { if (me.bitten) return; me.bitten = true; sounds.fight('bitten'); hands?.hurt(WOUND.bite); if (hands) { hands.raised = true; setTimeout(() => { hands.raised = false; }, 2600); } say('被咬了。你還是你，但別人看得到你的手。'); }
	// ---- the first day: news from the airport, and neighbours who mind it or do not
	const story = createStory({news: (kind, text, at) => { $('news').hidden = false; $('news').replaceChildren(...[`${kind}　${at}`, text].map((t, i) => Object.assign(document.createElement(i ? 'p' : 'b'), {textContent: t}))); clearTimeout(story.timer); story.timer = setTimeout(() => { $('news').hidden = true; }, 9000); }, event: happen});
	const door = p => { const s = shutters[p.home]; return {x: s.x, z: s.z, set: open => { if (s.open !== open && !(!open && Math.abs(me.z - s.z) < .6 && Math.abs(me.x - s.x) < 2)) setShutter(s, open); }}; };
	function happen(name) {
		const people = crowd.people, careful = people.filter(p => p.careful && !p.dead);
		if (name === 'worried') careful.forEach(p => p.protect());
		// back from the north, with a bandage over what is a bite
		if (name === 'returnee') { const p = people[RETURNEE]; p.away = false; p.hurt(WOUND.bandage, 'L'); p.bitten = .01; p.incubate = 190; }
		if (name === 'careful_home') careful.forEach(p => p.goHome(door(p)));
		if (name === 'night') { $('night').classList.add('on'); setTimeout(() => $('night').classList.remove('on'), 2600); careful.forEach(p => { p.away = true; }); }
		if (name === 'dead') people.filter(p => p.dead).forEach((p, i) => { p.away = false; p.den = p.post ?? [12 - i * 7, i - 1]; });      // they drift into the middle of the street, or to their post
	}
	function talk(dt) {
		talk.wait = (talk.wait ?? 0) - dt; if (me.fly || talk.wait > 0) return;
		for (const p of crowd.people) if (!p.dead && !p.away && !p.door && !p.turning && Math.abs(p.y - me.y) < 1 && Math.hypot(p.x - me.x, p.z - me.z) < 2.6 && (p.quiet ?? 0) < story.time) { p.quiet = story.time + 14; talk.wait = 5; return say(`「${lineFor(p, story.stage())}」`); }
	}
	{ const b = document.createElement('button'); b.textContent = '新聞'; b.onclick = () => { const list = $('news'); list.hidden = !list.hidden; clearTimeout(story.timer); list.replaceChildren(...story.read.flatMap(([at, kind, text]) => [Object.assign(document.createElement('b'), {textContent: `${kind}　${at}`}), Object.assign(document.createElement('p'), {textContent: text})])); b.blur(); }; $('places').append(b); }

	const raiseHands = () => { if (hands) hands.raised = !hands.raised; };
	{ const b = document.createElement('button'); b.textContent = '看手'; b.onclick = () => { raiseHands(); b.blur(); }; $('places').append(b); }

	// ---- fighting: click with the mouse locked, J, or the button
	const fighter = createFighter();
	let held = null;
	const rounds = {手槍: 0, 步槍: 0};      // each gun takes only its own
	function swing() {
		if (me.fly || !crowd) return;
		const blow = WEAPONS[held] ?? BLOW;
		if (blow.shot && !rounds[held]) { sounds.fight('empty'); say('喀。沒子彈了。'); return; }
		if (!fighter.swing(blow)) { if (fighter.stamina < blow.cost) say('喘不過氣，手抬不起來。'); return; }
		if (blow.shot) rounds[held]--;
		hands?.swing(); const landed = crowd.hit(me, blow); for (const name of blowSounds(held, blow.shot, landed)) sounds.fight(name); if (landed?.felled) say('牠倒下了，沒有再爬起來。');
	}
	addEventListener('keydown', e => { if (e.code === 'KeyJ' && !e.repeat && !e.ctrlKey && !e.metaKey) swing(); });
	$('view').addEventListener('mousedown', e => { if (e.button === 0 && document.pointerLockElement === $('view')) swing(); });
	{ const b = document.createElement('button'); b.textContent = '打'; b.onclick = () => { swing(); b.blur(); }; $('places').append(b); }
	/** the room the player stands in */
	function roomHere() {
		const h = !me.fly && under(me.x, me.z); if (!h) return null;
		const z = h.sign * (me.z - h.z);
		return h.plan.rooms.find(r => z >= r.z0 && z <= r.z1 && Math.abs(me.y - r.y) < 1) ?? null;
	}
	const found = () => { const w = roomHere()?.weapon; return w ? (input.isTouch || phone ? `這裡有${w}，點「撿」` : `這裡有${w}，按 G 拿`) : ''; };
	function pickUp() { const room = roomHere(); if (!room?.weapon) return; held = take(room, held); hands?.hold(held); const got = loot(room); if (got) rounds[held] += got; say(`拿起${held}。${got ? `撿到${got}發子彈。` : ''}${room.weapon ? (room.stock ? `架上還有${room.stock.length + 1}件。` : `${room.weapon}放在這裡。`) : ''}`); }
	addEventListener('keydown', e => { if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey && !e.metaKey) pickUp(); });
	{ const b = document.createElement('button'); b.textContent = '撿'; b.onclick = () => { pickUp(); b.blur(); }; $('places').append(b); }

	const sounds = createStreetSounds();
	{ const b = document.createElement('button'), label = () => { b.textContent = sounds.quiet ? '開聲音' : '靜音'; }, flip = () => { sounds.toggle(); label(); }; label(); b.onclick = () => { flip(); b.blur(); }; $('places').append(b); addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey) flip(); }); }

	const under = (x, z) => houses.find(h => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
	function floorHeight(x = me.x, z = me.z, y = me.y) { const h = under(x, z); if (h) return y > h.roof - STEP ? h.roof : floorAt(h.plan, h.sign * (x - h.x), h.sign * (z - h.z), y, STEP); return 0; }
	function blocked(x, z, y = me.y) { return walls.some(w => !w.off && x > w.x0 - BODY && x < w.x1 + BODY && z > w.z0 - BODY && z < w.z1 + BODY && y + 1.6 > w.y0 && y + .3 < w.y1); }
	function step(dt) {
		const from = [me.x, me.z];
		const {x: mx, y: my} = input.move, sin = Math.sin(me.yaw), cos = Math.cos(me.yaw), fast = input.held('ShiftLeft') || input.held('ShiftRight');
		if (me.fly) {
			const v = (fast ? FLY_FAST : FLY) * dt, level = Math.cos(me.pitch), up = (input.held('Space') || lift.up) - (input.held('KeyQ') || lift.down);
			me.x += (mx * cos - my * sin * level) * v; me.z += (-mx * sin - my * cos * level) * v; me.y = Math.max(-EYE + .4, Math.min(BOUNDS.y, me.y + (my * Math.sin(me.pitch) + up) * v)); me.eye = EYE;
		} else {
			const v = (fast ? RUN : WALK) * dt, dx = (mx * cos - my * sin) * v, dz = (-mx * sin - my * cos) * v, stuck = blocked(me.x, me.z);      // already inside a wall (landed there): let the player walk out
			if (stuck || !blocked(me.x + dx, me.z)) me.x += dx; if (stuck || !blocked(me.x, me.z + dz)) me.z += dz;
			const floor = floorHeight(); if (me.y > floor + .02) { me.fall += GRAVITY * dt; me.y = Math.max(floor, me.y - me.fall * dt); } else { me.y += (floor - me.y) * Math.min(1, dt * 12); me.fall = 0; }
			me.eye = EYE;
		}
		if (crowd) { fighter.update(dt); story.update(dt); $('clock').textContent = story.clock() + (held ? `　拿著${held}${WEAPONS[held].shot ? ` ${rounds[held]}發` : ''}` : '') + (fighter.stamina < 100 ? `　體力 ${Math.round(fighter.stamina)}` : ''); crowd.update(dt, me, bitten); talk(dt); }
		me.x = Math.max(-BOUNDS.x, Math.min(BOUNDS.x, me.x)); me.z = Math.max(-BOUNDS.z, Math.min(BOUNDS.z, me.z));
		const moved = me.fly ? 0 : Math.hypot(me.x - from[0], me.z - from[1]), house = under(me.x, me.z), indoors = !!house && me.y < house.roof - STEP;
		const surface = house || Math.abs(me.z) > ROAD / 2 && Math.abs(me.x) < HALF * 9 && Math.abs(me.z) < ROAD / 2 + DEPTH ? 'tile' : Math.abs(me.z) <= ROAD / 2 && Math.abs(me.x) < 21 ? 'road' : 'soil';
		status();
		{ const near = !me.fly && me.y < 1 && shutters.filter(s => Math.hypot(s.x - me.x, s.z - me.z) < 3).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0], text = found() || (near ? (input.isTouch || phone ? `點「鐵門」${near.open ? '關' : '開'}門` : `E ${near.open ? '關' : '開'}鐵門`) : ''); if ($('prompt').textContent !== text) { $('prompt').textContent = text; $('prompt').hidden = !text; } }
		sounds.update(dt, me.y - floorHeight() > .1 ? 0 : moved, surface, indoors);      // no steps in mid air
		hands?.update(dt, dt ? moved / dt : 0, me.pitch);
	}
	function draw() { camera.position.set(me.x, me.y + me.eye, me.z); camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ'); ground.blades.update(camera, me); renderer.render(scene, camera); if (hands && !me.fly) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(hands.stage, hands.camera); renderer.autoClear = true; } }
	function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 78 : 66; camera.updateProjectionMatrix(); hands?.resize(camera.aspect); }
	addEventListener('resize', resize); resize(); go(PLACES[0]); draw(); load.done();
	let last = performance.now();
	renderer.setAnimationLoop(now => { step(Math.min(.05, Math.max(0, now - last) / 1000)); last = now; draw(); });
	// people and hands too
	const inhabited = Promise.all([createHands({scene, url, loader}).then(h => { hands = h; h.hold(held); h.resize(camera.aspect); if (me.bitten) h.hurt(WOUND.bite); }),
		createCrowd({scene, url, loader, textures, level: phone ? 1 : 0, world: {blocked, floor: floorHeight}}).then(c => { for (const p of [...CAST, ...DEAD]) c.add(p); for (const p of c.people) if (p.friend !== undefined) p.friend = c.people[p.friend]; crowd = c; })]).then(() => { Object.assign(window.street, {crowd, hands, inhabited: true}); }).catch(e => console.error(e));
	// furniture comes in after the street is already walkable
	furnish(scene, url, loader, furniture).then(() => { return inhabited.then(() => { window.street.furnished = true; }); }).catch(e => console.error(e));
	window.street = {me, step, draw, shutters, scene, story, bitten, info: renderer.info.render, stop: () => renderer.setAnimationLoop(null)};      // for tests
}

/** One InstancedMesh per mesh of each furniture model, for all the places it stands */
async function furnish(scene, url, loader, furniture) {
	const index = await fetch(url(FURNITURE + 'index.json')).then(r => r.json()), items = Object.assign({}, ...Object.values(index.categories).map(c => c.items));
	await Promise.all([...furniture].map(async ([name, places]) => {
		const root = (await loader.loadAsync(url(FURNITURE + items[name].file))).scene; root.updateMatrixWorld(true);
		root.traverse(o => {
			if (!o.isMesh) return;
			const mesh = new THREE.InstancedMesh(o.geometry, o.material, places.length);
			places.forEach((m, i) => mesh.setMatrixAt(i, m.clone().multiply(o.matrixWorld)));
			mesh.receiveShadow = true; scene.add(mesh);
		});
	}));
}

/** One entry per mesh, moved into model space, all with the same attributes so they can be merged */
function flatten(root) {
	const out = []; root.updateMatrixWorld(true);
	root.traverse(o => {
		if (!o.isMesh) return;
		const from = o.geometry, n = from.attributes.position.count, g = new THREE.BufferGeometry();
		for (const [name, size, fill] of [['position', 3, 0], ['normal', 3, 0], ['uv', 2, 0], ['color', 3, 1]]) {
			const a = from.attributes[name], v = new Float32Array(n * size).fill(fill);
			if (a) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) v[i * size + c] = a.getComponent(i, c);
			g.setAttribute(name, new THREE.BufferAttribute(v, size));
		}
		g.setIndex(from.index ? Array.from(from.index.array) : Array.from({length: n}, (_, i) => i)); if (!from.attributes.normal) g.computeVertexNormals();
		g.applyMatrix4(o.matrixWorld); out.push({name: o.name, material: o.material, geometry: g});
	});
	return out;
}

/** The land around the houses and the dirt on the road, mixed from the library's textures by partmoor's `ground`: no masks to paint, no repeats */
function groundLayers(map) {
	const layer = (texture, size, bumps, more) => ({map: map('ground/' + texture, 'c'), normal: bumps ? map('ground/' + texture, 'n') : null, size, ...more});
	const soil = {...layer('dirt_weedy', 3, true), tint: [.95, .92, .88]}, gravel = layer('gravel', 2.2, true), moss = {...layer('moss_soil', 3.4, !phone), tint: [.58, .84, .8]}, grass = {...layer('hill_grass', 4.2, !phone), tint: [.62, .72, .55]};
	// metres outside the block of houses and road, and uneven patches from noise
	const lines = `float side = max(abs(at.x) - ${(HALF * 9 + .6).toFixed(2)}, abs(at.y) - ${(ROAD / 2 + DEPTH).toFixed(2)});
		float big = groundNoise(at / 17.) * .55 + groundNoise(at / 5.3 + 40.) * .3 + groundNoise(at / 1.4 + 80.) * .15, fine = groundNoise(at / 1.9 + 9.) * .6 + groundNoise(at / .45 + 70.) * .4;`;
	const amounts = {
		grass: 'smoothstep(2., 15., side + (fine - .5) * 5. + (big - .5) * 34.) * smoothstep(.12, .42, fine + smoothstep(8., 30., side) * .2)',
		moss: 'smoothstep(.5, .72, 1. - big + (fine - .5) * .3) * smoothstep(1., 9., side + big * 6.)',
		gravel: 'smoothstep(3.2, .4, abs(side) + (fine - .5) * 3.5 + (big - .5) * 4.)'
	};
	return {
		// blades only outside the block, never through a floor, and not on the gravel
		blades: createGrass({lines, grass: amounts.grass, moss: amounts.moss, bare: `max(${amounts.gravel}, step(side, .3))`, size: phone ? 22 : 32, spacing: phone ? .3 : .25, y: -.02}),
		land: m => { Partmoor.layerGround(m, {lines, layers: [soil,
			{...grass, amount: amounts.grass},
			{...moss, amount: amounts.moss},
			{...gravel, amount: amounts.gravel}]}); return m; },
		// soil and gravel lie over the edge of the asphalt, much more at the two ends where the road stops
		road: m => { Partmoor.layerGround(m, {lines: lines + `float edge = min(${(ROAD / 2).toFixed(2)} - abs(at.y), (21. - abs(at.x)) * .35);`, layers: [
			{...gravel, amount: 'smoothstep(.75, .05, edge + (fine - .5) * .9 + (big - .45) * 1.3)'},
			{...soil, amount: 'smoothstep(.5, .0, edge + (fine - .5) * .7 + (big - .4) * 1.1)'}]}); return m; }
	};
}

/** Plain asphalt with patches, tyre marks and faded lines, drawn here */
function asphalt(renderer) {
	const c = document.createElement('canvas'), W = c.width = phone ? 2048 : 4096, H = c.height = W / 4, q = c.getContext('2d'), s = W / 4096; q.scale(s, s); q.fillStyle = '#6a6966'; q.fillRect(0, 0, 4096, 1024);
	for (let n = 0; n < 90000; n++) { const v = 60 + random() * 60; q.fillStyle = `rgba(${v},${v},${v},.45)`; q.fillRect(random() * 4096, random() * 1024, 3, 3); }
	for (let n = 0; n < 9; n++) { q.fillStyle = `rgba(35,36,38,${.25 + random() * .3})`; q.fillRect(random() * 3800, random() * 850, 150 + random() * 500, 60 + random() * 130); }
	for (const y of [330, 690]) { const g = q.createLinearGradient(0, y - 90, 0, y + 90); g.addColorStop(0, 'rgba(30,30,32,0)'); g.addColorStop(.5, 'rgba(30,30,32,.28)'); g.addColorStop(1, 'rgba(30,30,32,0)'); q.fillStyle = g; q.fillRect(0, y - 90, 4096, 180); }
	q.fillStyle = 'rgba(222,220,210,.8)'; for (const y of [92, 922]) q.fillRect(0, y, 4096, 11); q.fillStyle = 'rgba(214,176,60,.8)'; for (let x = 0; x < 4096; x += 410) q.fillRect(x, 507, 200, 11);
	const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
}

function light(scene, renderer) {
	const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(47), THREE.MathUtils.degToRad(-38)), sky = new Sky(), dome = new THREE.Scene(); sky.scale.setScalar(900); sky.material.uniforms.sunPosition.value = sun; sky.material.uniforms.turbidity.value = 9; sky.material.uniforms.rayleigh.value = .45; dome.add(sky);
	scene.environment = new THREE.PMREMGenerator(renderer).fromScene(dome).texture; scene.environmentIntensity = .3; scene.fog = new THREE.Fog('#d6dedf', 45, 190);
	const c = document.createElement('canvas'); c.width = 8; c.height = 512; const q = c.getContext('2d'), g = q.createLinearGradient(0, 0, 0, 512); for (const [at, color] of [[0, '#5f94c4'], [.42, '#b4d0e2'], [.5, '#dfe6e6'], [1, '#b9b8ae']]) g.addColorStop(at, color); q.fillStyle = g; q.fillRect(0, 0, 8, 512);
	const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
	const lamp = new THREE.DirectionalLight('#fff0d8', 4.6); lamp.position.copy(sun).multiplyScalar(70); lamp.castShadow = true; lamp.shadow.mapSize.setScalar(phone ? 2048 : 4096); Object.assign(lamp.shadow.camera, {left: -32, right: 32, top: 32, bottom: -32, near: 5, far: 150}); lamp.shadow.bias = -.0005; lamp.shadow.normalBias = .04;
	scene.add(lamp, new THREE.HemisphereLight('#e4e8e8', '#9a907e', 1.5)); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;      // nothing moves, so shadows are drawn once
}

main().catch(e => { console.error(e); load.fail(); });
