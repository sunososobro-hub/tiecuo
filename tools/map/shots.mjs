// Pictures of the built site with our own map and, from the same spot, with only the one of Streets GL.
//   npm run build && node tools/map/shots.mjs <folder>      needs playwright and an open network
import {createServer} from 'node:http';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {extname, join, normalize} from 'node:path';

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const out = process.argv[2] ?? 'shots';
const Views = {      // the first two are the spots of tools/preview.mjs
	street: '24.912878,121.143494,14,0,45',
	air: '24.912380,121.144043,24,60,130',
	town: '24.91100,121.14600,40,30,900',
	// Around Mount Fuji (#668), only our own map. Low and level to look for the mountain, with the fog off; the last one as people see it
	'fuji-south': '35.5170,138.7500,4,180,3000',
	'fuji-near': '35.4550,138.7450,3,180,3500',
	'fuji-near-north': '35.4550,138.7450,3,0,3500',
	'fuji-town': '35.5000,138.7650,30,180,1200'
};
const Own = 'map.jovenven.com', Original = 'tiles.streets.gl';
const Size = {width: 960, height: 540}, WaitMs = Number(process.env.WAIT ?? 90000);
const Types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm'};

const server = createServer((request, response) => {
	const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));

	try {
		const body = readFileSync(join('build', path === '/' ? 'index.html' : path));
		response.writeHead(200, {'Content-Type': Types[extname(path === '/' ? '.html' : path)] ?? (path === '/' ? 'text/html' : 'application/octet-stream')});
		response.end(body);
	} catch {
		response.writeHead(404).end();
	}
}).listen(0);
const site = `http://localhost:${server.address().port}`;
const report = {};
mkdirSync(out, {recursive: true});
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHROME || undefined});

for (const [view, hash] of Object.entries(Views).filter(([view]) => !process.env.ONLY || view === process.env.ONLY)) {
	for (const kind of view.startsWith('fuji') ? ['own'] : ['own', 'original']) {
		const context = await browser.newContext({viewport: Size});
		const page = await context.newPage();
		const seen = {own: 0, original: 0, originalTiles: [], failed: [], errors: []};

		if (kind === 'original') {
			await context.route(url => url.hostname.includes(Own), route => route.abort());
		}

		context.on('response', response => {
			const {hostname} = new URL(response.url());
			seen.own += hostname.includes(Own) && response.ok() ? 1 : 0;
			seen.original += hostname === Original && response.url().includes('/vector/') && response.ok() ? 1 : 0;

			if (hostname === Original && response.url().includes('/vector/')) {
				seen.originalTiles.push(response.url().split('/vector/')[1]);
			}

			if (response.status() >= 400 && seen.failed.length < 10) {
				seen.failed.push(`${response.status()} ${response.url()}`);
			}
		});
		const note = text => seen.errors.length < 10 && !seen.errors.includes(text) && seen.errors.push(text);
		page.on('pageerror', error => note(String(error.stack ?? error).slice(0, 500)));
		page.on('console', message => ['error', 'warning'].includes(message.type()) && note(message.text().slice(0, 300)));

		const start = Date.now();
		const query = view.startsWith('fuji') && view !== 'fuji-town' ? 'fly&mist=0' : 'fly';
		await page.goto(`${site}/?${query}#${hash}`);
		await page.waitForTimeout(WaitMs);
		await page.screenshot({path: join(out, `${view}-${kind}.png`), timeout: 120000});
		seen.seconds = Math.round((Date.now() - start) / 1000);
		report[`${view}-${kind}`] = seen;
		console.log(view, kind, JSON.stringify(seen));
		await context.close();
	}
}

writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, '\t'));
await browser.close();
server.close();
