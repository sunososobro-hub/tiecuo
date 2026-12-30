// Pictures of a swapped file, the live one and the new one from the same place in the same light, and what can be told from them by numbers
// (tools/promotegate.mjs, issue #993). One sheet for each pair: near and small, live on the left. Whether the new one is more beautiful is for
// people to say; the numbers only find what is gone, broken, blurred, black or of another size.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** In the page. `pair`: two addresses of a file. Gives the sheet and, for each of the two, what its picture is like */
async function draw({pair, isModel}) {
	const Size = 480, sheet = document.createElement('canvas');
	sheet.width = Size * 4;
	sheet.height = Size;
	const paper = sheet.getContext('2d', {willReadFrequently: true});
	paper.fillStyle = '#8a8f94';
	paper.fillRect(0, 0, sheet.width, Size);

	/** What a picture is like, of the pixels something was drawn on */
	const read = canvas => {
		const c = document.createElement('canvas');
		c.width = c.height = Size;
		const t = c.getContext('2d', {willReadFrequently: true});
		t.drawImage(canvas, 0, 0);
		const {data} = t.getImageData(0, 0, Size, Size), at = i => (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) / 255;
		let n = 0, light = 0, detail = 0, black = 0, pairs = 0;
		for (let y = 0; y < Size - 1; y++) for (let x = 0; x < Size - 1; x++) {
			const i = (y * Size + x) * 4;
			if (data[i + 3] < 200) continue;
			const l = at(i);
			n++;
			light += l;
			if (l < 0.02) black++;
			for (const j of [i + 4, i + Size * 4]) if (data[j + 3] >= 200) { detail += Math.abs(at(j) - l); pairs++; }
		}
		return {cover: n / Size / Size, light: n ? light / n : 0, detail: pairs ? detail / pairs : 0, black: n ? black / n : 0};
	};

	const told = [];
	if (!isModel) {
		for (const [i, url] of pair.entries()) {
			const picture = await createImageBitmap(await (await fetch(url)).blob()), c = document.createElement('canvas');
			c.width = c.height = Size;
			c.getContext('2d').drawImage(picture, 0, 0, Size, Size);
			paper.drawImage(c, i * Size, 0);
			told.push(read(c));
		}
		return {sheet: sheet.toDataURL('image/png'), told};
	}

	const THREE = await import('three'), {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js');
	const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true});
	renderer.setSize(Size, Size, false);
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	let box = null;
	for (const [i, url] of pair.entries()) {
		const {scene: model} = await new GLTFLoader().loadAsync(url), scene = new THREE.Scene();
		// people keep simpler bodies and what goes over them in the same file: only the finest is looked at
		const meshes = [];
		model.traverse(one => { if (one.isMesh) meshes.push(one); });
		if (meshes.some(one => /^near/.test(one.name) || /^near/.test(one.parent?.name))) {
			for (const one of meshes) one.visible = /^near/.test(one.name) || /^near/.test(one.parent?.name);
		}
		scene.add(model, new THREE.HemisphereLight(0xffffff, 0x777066, 1.6));
		const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
		sun.position.set(2, 3, 2.5);
		scene.add(sun);
		scene.updateMatrixWorld(true);
		// both are seen with the camera of the live one, so that another size shows
		if (!box) {
			box = new THREE.Box3();
			for (const one of meshes) if (one.visible) box.expandByObject(one, true);
		}
		const middle = box.getCenter(new THREE.Vector3()), radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.01);
		for (const [k, far] of [2.6, 10].entries()) {
			const camera = new THREE.PerspectiveCamera(45, 1, radius / 50, radius * 50);
			camera.position.set(0.55, 0.3, 1).normalize().multiplyScalar(radius * far).add(middle);
			camera.lookAt(middle);
			renderer.render(scene, camera);
			paper.drawImage(renderer.domElement, (k * 2 + i) * Size, 0);
			if (k === 0) told.push(read(renderer.domElement));
		}
	}
	renderer.dispose();
	return {sheet: sheet.toDataURL('image/png'), told};
}

/** What two screenshots are like: light and detail, of all their pixels */
async function readShots(urls) {
	const told = [];
	for (const url of urls) {
		const picture = await createImageBitmap(await (await fetch(url)).blob()), c = document.createElement('canvas'), t = c.getContext('2d', {willReadFrequently: true});
		c.width = picture.width;
		c.height = picture.height;
		t.drawImage(picture, 0, 0);
		const {data} = t.getImageData(0, 0, c.width, c.height), at = i => (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) / 255;
		let light = 0, detail = 0, black = 0;
		const n = c.width * c.height;
		for (let i = 0; i < data.length - 4; i += 4) {
			const l = at(i);
			light += l;
			detail += Math.abs(at(i + 4) - l);
			if (l < 0.02) black++;
		}
		told.push({light: light / n, detail: detail / n, black: black / n});
	}
	return told;
}

/**
 * @param read gives the bytes of a file of the library by its path
 * @returns `pair(name, live, next, file)` and `shots(live, next)`, and `close`
 */
export default async function openPictures(read) {
	const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
	const kinds = {'.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary'};
	const server = http.createServer(async (request, answer) => {
		const url = decodeURIComponent(request.url);
		try {
			const body = url === '/' ? '<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>' :
				url.startsWith('/three/') ? fs.readFileSync(path.join(root, 'node_modules', url)) :
					url.startsWith('/shot/') ? fs.readFileSync(url.slice(5)) : await read(url.slice(6));
			answer.writeHead(200, {'content-type': url === '/' ? 'text/html' : kinds[path.extname(url)] ?? 'application/octet-stream'});
			answer.end(body);
		} catch (e) {
			answer.writeHead(404);
			answer.end(String(e));
		}
	});
	await new Promise(done => server.listen(0, '127.0.0.1', done));
	const browser = await chromium.launch({executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
	const page = await browser.newPage();
	await page.goto(`http://127.0.0.1:${server.address().port}/`);
	return {
		async pair(live, next, file) {
			const {sheet, told} = await page.evaluate(draw, {pair: [live, next].map(one => `/file/${one}`), isModel: /\.glb$/.test(live)});
			fs.writeFileSync(file, Buffer.from(sheet.split(',')[1], 'base64'));
			return told;
		},
		shots: (live, next) => page.evaluate(readShots, [live, next].map(one => `/shot${path.resolve(one)}`)),
		async close() { await browser.close(); server.close(); }
	};
}
