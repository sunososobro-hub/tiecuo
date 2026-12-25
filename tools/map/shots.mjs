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
	town: '24.91100,121.14600,40,30,900'
};
const Own = 'tiecuo-map', Original = 'tiles.streets.gl';
const Size = {width: 960, height: 540}, QuietMs = 20000, LongestMs = 240000;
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
const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHROME || undefined});

for (const [view, hash] of Object.entries(Views)) {
	for (const kind of ['own', 'original']) {
		const context = await browser.newContext({viewport: Size});
		const page = await context.newPage();
		const seen = {own: 0, original: 0, failed: [], errors: []};
		let last = Date.now();

		if (kind === 'original') {
			await context.route(url => url.hostname.includes(Own), route => route.abort());
		}

		context.on('response', response => {
			const {hostname} = new URL(response.url());
			last = Date.now();
			seen.own += hostname.includes(Own) && response.ok() ? 1 : 0;
			seen.original += hostname === Original && response.url().includes('/vector/') && response.ok() ? 1 : 0;

			if (response.status() >= 400 && seen.failed.length < 10) {
				seen.failed.push(`${response.status()} ${response.url()}`);
			}
		});
		page.on('pageerror', error => seen.errors.push(String(error).slice(0, 200)));

		const start = Date.now();
		await page.goto(`${site}/#${hash}`);
		await page.waitForTimeout(QuietMs);

		while (Date.now() - last < QuietMs && Date.now() - start < LongestMs) {
			await page.waitForTimeout(1000);
		}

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
