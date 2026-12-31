// Pictures and counts of the models with a shared surface (#1046): off and on, WebGPU and WebGL2, one and 48 copies.
//   node tools/surface-shot.mjs <out folder>     needs playwright and Chrome; software drawing, so no frame times
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const R = createRequire(new URL('../package.json', import.meta.url));
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
const root = new URL('..', import.meta.url).pathname;
const out = path.resolve(process.argv[2] || 'surface-shots');

fs.mkdirSync(out, {recursive: true});
const bundle = (await R('esbuild').build({
	entryPoints: [path.join(root, 'tools/surface-shot.entry.ts')], bundle: true, write: false, format: 'esm',
	tsconfig: path.join(root, 'tsconfig.json'), logLevel: 'warning'
})).outputFiles[0].text;
const server = http.createServer((q, r) => {
	const url = q.url.split('?')[0];
	if (url === '/') return r.writeHead(200, {'content-type': 'text/html'}).end('<body style="margin:0"><script type="module" src="/b.js"></script>');
	if (url === '/b.js') return r.writeHead(200, {'content-type': 'text/javascript'}).end(bundle);
	fs.readFile(path.join(root, 'src/resources', path.normalize(url)), (e, b) => r.writeHead(e ? 404 : 200).end(b));
});
await new Promise(y => server.listen(0, '127.0.0.1', y));
const browser = await chromium.launch({
	executablePath: process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined),
	args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu',
		'--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader']
});
const results = {};

for (const gpu of ['webgpu', 'webgl']) {
	for (const copies of [1, 48]) {
		for (const pbr of ['off', 'test']) {
			const page = await browser.newPage({viewport: {width: 1200, height: 800}});
			const name = `${gpu}-${copies}-${pbr}`;

			page.on('pageerror', e => console.log(name, e.message));
			page.on('console', m => m.type() === 'error' && console.log(name, m.text().slice(0, 300)));
			await page.goto(`http://127.0.0.1:${server.address().port}/?gpu=${gpu}&copies=${copies}&pbr=${pbr}`);
			await page.waitForFunction(() => window.result, null, {timeout: 300000});
			results[name] = await page.evaluate(() => window.result);
			await page.screenshot({path: `${out}/${name}.png`, timeout: 300000});
			console.log(name, JSON.stringify(results[name]));
			await page.close();
		}
	}
}

fs.writeFileSync(`${out}/result.json`, JSON.stringify(results, null, 1));
await browser.close();
server.close();
