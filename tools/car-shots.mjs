// Every car of src/lib/game/cars.ts beside each other, drawn by src/app/three/cars.ts without the map around it. For a look at a new body or paint.
//   node tools/car-shots.mjs <meshmoor checkout> <out folder>        LEVEL=near|mid|far (all by default), NIGHT=1, GPU=webgpu (WebGL2 by default), ONLY=sedan_body
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process'; import {createRequire} from 'node:module';
import {build} from 'esbuild';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
const [,, meshmoor, out] = process.argv, src = path.join(import.meta.dirname, '../src'), {LEVEL, NIGHT = '', GPU = 'webgl', ONLY = ''} = process.env;
const entry = `
import * as THREE from 'three/webgpu';
import {uniform} from 'three/tsl';
import createCars from '~/app/three/cars';
import {CarKinds} from '~/lib/game/cars';
import ModelLibrary from '~/app/world/ModelLibrary';
const night = ${!!NIGHT}, kinds = CarKinds.map((kind, i) => ({...kind, i})).filter(({body}) => !'${ONLY}' || '${ONLY}'.split(',').includes(body));
const renderer = new THREE.WebGPURenderer({antialias: true, forceWebGL: ${GPU !== 'webgpu'}, reversedDepthBuffer: true});
const scene = new THREE.Scene(), world = new THREE.Group(), camera = new THREE.PerspectiveCamera(30, 2, 0.1, 3000);
const sky = {horizon: uniform(night ? new THREE.Color(0.012, 0.018, 0.035) : new THREE.Color(0.52, 0.68, 0.86)), zenith: uniform(night ? new THREE.Color(0.004, 0.007, 0.018) : new THREE.Color(0.12, 0.27, 0.56))};
const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.91, 0.78), night ? 0 : 7), ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({color: 0x6A6A68, roughness: 0.9}));
const cars = [], street = {cars, isTraffic: true};
scene.background = sky.horizon.value; world.position.set(-13000000, 0, -2800000); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
sun.position.set(-20, 40, 30); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, {left: -40, right: 40, top: 40, bottom: -40, far: 200}); sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0005;
scene.add(world, sun, sun.target, ground, new THREE.HemisphereLight(night ? new THREE.Color(0.05, 0.07, 0.13) : new THREE.Color(0.82, 0.88, 1), night ? new THREE.Color(0.02, 0.02, 0.03) : new THREE.Color(0.42, 0.4, 0.34), 3));
let x = 0;
for (const kind of kinds) { x += kind.width / 2 + 0.6; cars.push({car: {type: 'car', kind: kind.i, paint: kind.i * 5 % kind.paints.length, s: 0.2, length: kind.length}, x: 13000000 + x, y: 0, z: 2800000, heading: 0, pitch: 0, roll: 0, scale: 1}); x += kind.width / 2 + 0.6; }
renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.NeutralToneMapping; renderer.setSize(1600, 800); document.body.append(renderer.domElement); ModelLibrary.connect();
let part;
const look = (level, turn, high) => { const away = 50, middle = x / 2;
	camera.position.set(middle + Math.sin(turn) * away, away * high, Math.cos(turn) * away); camera.lookAt(middle, 0.9, 0); camera.fov = 2 * Math.atan(Math.max(2, x * 0.22) / away) * 180 / Math.PI; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
window.draw = async (level, turn, high) => { if (!part) { await renderer.init(); part = createCars({renderer, scene, camera, world, sky, view: {windowLight: uniform(night ? 0.5 : 0), time: uniform(0.02)}, quality: {level: {houseReach: 1}}, warmup: {prepare: async () => {}}, systemManager: {getSystem: () => street}}); }
	look(level, turn, high); part.limits = {near: [1e3, 1e3], mid: [0, 1e3], far: [0, 0]}[level];
	for (let i = 0; i < 400 && (i < 3 || part.loads > 0 || part.wanted.size > 0); i++) { part.update(0.016); await new Promise(done => setTimeout(done, 50)); }
	scene.updateMatrixWorld(); part.update(0.016); scene.updateMatrixWorld(); renderer.render(scene, camera); return renderer.info.render.triangles; };
`;
const bundle = await build({stdin: {contents: entry, resolveDir: src, loader: 'ts'}, bundle: true, write: false, format: 'esm', target: 'es2022', alias: {'~': src, 'three/webgpu': 'three-webgpu/webgpu', 'three/tsl': 'three-webgpu/tsl'},
	plugins: [{name: 'no map', setup: b => { b.onResolve({filter: /systems\/StreetSystem$/}, () => ({path: 'street', namespace: 'none'})); b.onLoad({filter: /.*/, namespace: 'none'}, () => ({contents: 'export default class {}'})); }}]});
const server = http.createServer((q, r) => { r.writeHead(200, {'content-type': q.url === '/a.js' ? 'text/javascript' : 'text/html'}); r.end(q.url === '/a.js' ? bundle.outputFiles[0].contents : '<body style="margin:0"><script type="module" src="/a.js"></script>'); }).listen(0, '127.0.0.1');
await new Promise(done => server.on('listening', done));
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader']});
const page = await browser.newPage({viewport: {width: 1600, height: 800}}), headers = {'access-control-allow-origin': '*'};
page.on('console', m => ['error', 'warning'].includes(m.type()) && !/GL Driver Message/.test(m.text()) && console.log(m.text().slice(0, 600))); page.on('pageerror', e => console.log('ERR', e.message));
await page.route('https://models.jovenven.com/**', route => { const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
	if (file.startsWith('o/')) return route.fulfill({body: fs.readFileSync(path.join(meshmoor, file.slice(2))), headers});
	if (file.startsWith('v/')) return route.fulfill({json: {ref: '0'.repeat(40)}, headers});
	return route.fulfill({json: {files: Object.fromEntries(execFileSync('git', ['-C', meshmoor, 'ls-files'], {maxBuffer: 1e8}).toString().split('\n').map(f => [f, f]))}, headers}); });
await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.draw, null, {timeout: 60000}); fs.mkdirSync(out, {recursive: true});
for (const level of LEVEL ? [LEVEL] : ['near', 'mid', 'far']) for (const [name, turn, high] of [['front', 0.5, 0.3], ['back', Math.PI - 0.5, 0.3]]) {
	console.log(level, name, 'triangles', await page.evaluate(([a, b, c]) => window.draw(a, b, c), [level, turn, high])); await page.screenshot({path: path.join(out, `${level}-${name}.png`), timeout: 120000}); }
await browser.close(); server.close();
