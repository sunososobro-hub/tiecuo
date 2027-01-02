// Pictures of the stations of the scenery train alone, without the map: seconds instead of minutes (#1328)
//   node tools/train/station-shot.mjs <out folder> [station=name,name] [view=along,right,up,turn,down ...]     needs playwright and Chrome
// A view: meters along the station, to the right of the line, over the platform; degrees to the right, and down. Without one: two
// on the platform and one from the front of a train. GPU=webgpu takes that in the place of WebGL2; SHUT=1 leaves the gates shut.
// seat=turn,down and front=turn,down look out of the train, degrees to the left and down. AT=<m> puts the train so many meters farther along
// (the stretch from 450 m before the station to 250 m after it is there); EMPTY=1 leaves it out.
// FRAMES=1 tells how long a frame takes with WebGL2, in software: for before and after only
// PHONE=390x844 is a phone of that size: the pictures and shaders a phone gets
// The light is not that of the game: for the look in there use tools/preview.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const R = createRequire(new URL('../../package.json', import.meta.url));
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
const root = new URL('../..', import.meta.url).pathname;
const [, , folder = 'station-shots', ...asked] = process.argv;
const out = path.resolve(folder);
const [width, height] = (process.env.PHONE || '').split('x').map(Number), PHONE = {width, height};
const line = JSON.parse(fs.readFileSync(path.join(root, 'src/resources/train/line.json'), 'utf8'));
const stations = asked.find(word => word.startsWith('station='))?.slice(8).split(',') ?? line.stations.map(({name}) => name);
const views = asked.filter(word => /^(view|seat|front)=/.test(word)).map(word => {
	const [from, numbers] = word.split('=');

	return Object.assign(numbers.split(',').map(Number), from === 'view' ? {} : {from});
});

fs.mkdirSync(out, {recursive: true});
const bundle = (await R('esbuild').build({
	entryPoints: [path.join(root, 'tools/train/station-shot.entry.ts')], bundle: true, write: false, format: 'esm', target: 'es2022',
	tsconfig: path.join(root, 'tsconfig.json'), logLevel: 'warning', loader: {'.worker.ts': 'empty'},
	// as webpack.config.js: the older three.js draws now and then one material with the picture of another (WebGL2)
	alias: {'three/webgpu': 'three-webgpu/webgpu', 'three/tsl': 'three-webgpu/tsl', 'three/addons': 'three-webgpu/addons'}
})).outputFiles[0].text;
const server = http.createServer((q, r) => {
	const url = decodeURIComponent(q.url.split('?')[0]);
	if (url === '/') return r.writeHead(200, {'content-type': 'text/html'}).end('<body style="margin:0;overflow:hidden"><script type="module" src="/b.js"></script>');
	if (url === '/b.js') return r.writeHead(200, {'content-type': 'text/javascript'}).end(bundle);
	fs.readFile(path.join(root, 'src/resources', path.normalize(url)), (e, b) => r.writeHead(e ? 404 : 200).end(b));
});
await new Promise(y => server.listen(0, '127.0.0.1', y));
const browser = await chromium.launch({
	executablePath: process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined),
	args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu',
		'--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader']
});

for (const station of stations) {
	const page = await browser.newPage(process.env.PHONE ? {viewport: PHONE, isMobile: true, hasTouch: true} : {viewport: {width: 1000, height: 560}});

	page.on('pageerror', e => console.log(station, e.message));
	page.on('console', m => m.type() === 'error' && console.log(station, m.text().slice(0, 300)));
	await page.goto(`http://127.0.0.1:${server.address().port}/?gpu=${process.env.GPU || 'webgl'}&station=${encodeURIComponent(station)}${process.env.SHUT ? '&shut' : ''}${process.env.EMPTY ? '&empty' : ''}${process.env.FRAMES ? '&time' : ''}${process.env.AT ? `&at=${process.env.AT}` : ''}`);
	await page.waitForFunction(() => window.isReady, null, {timeout: 60000});
	await page.evaluate(() => window.show([0, 0, 2, 0, 0]));
	await page.evaluate(() => window.show([0, 0], 'seat'));
	await page.waitForTimeout(4000);
	// the middle of its first platform, beside the track the train is on
	const near = line.platforms.filter(({d}) => Math.abs(d - line.stations.find(({name}) => name === station).distance) < 80).length;
	const shown = views.length || !near ? views : [[-35, -4.2, 1.65, 8, 2], [25, -4.2, 1.65, 190, 2], [-50, 0, 1.6, 0, 0]];

	for (const [i, view] of shown.entries()) {
		const [draws, triangles, ms] = await page.evaluate(([v, from]) => window.show(v, from), [[...view], view.from]);
		await page.screenshot({path: `${out}/${station}-${i}.png`, timeout: 300000});
		console.log(station, view.join(','), 'draws', draws, 'triangles', triangles, ...(ms ? ['ms', Math.round(ms)] : []));
	}

	await page.close();
}

await browser.close();
server.close();
