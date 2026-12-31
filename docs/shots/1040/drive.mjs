// Drives its own Chrome window over CDP and runs measure.js on the views of docs/map-move-baseline.md.
// node docs/shots/1040/drive.mjs <vsync|uncapped> <webgpu|webgl> <out dir> [view ids...]
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VIEWS = {
	ludao: '22.65920,121.47520,30,0,100',
	nanfangao: '24.58300,121.86650,30,0,100',
	taipei101: '25.03306,121.56330,5,65,40',
	douliu: '23.71307,120.54435,30,0,100',
	farm: '23.74200,120.50000,30,0,100',
	mountain: '25.16500,121.54500,30,0,100',
	fuji: '35.47190,138.79190,10,225,200',
};
const [sync, gpu, out, ...ids] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const measure = fs.readFileSync(new URL('measure.js', import.meta.url), 'utf8').replace(/^\/\/.*$/gm, '').trim().replace(/;$/, '');
fs.mkdirSync(out, {recursive: true});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-1040-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
	`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
	'--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
	'--force_high_performance_gpu', '--force-device-scale-factor=1', '--window-position=0,0', '--window-size=1300,860',
	...(sync === 'uncapped' ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), 'about:blank',
]);
let ws, seq = 0, lastNet = Date.now();
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
	pending.set(++seq, {res, rej});
	ws.send(JSON.stringify({id: seq, method, params}));
});
const evaluate = async expression => {
	const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
	if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
	return r.result.value;
};
const rafCheck = () => evaluate(`new Promise(y => {const t = []; const end = performance.now() + 2000;
	const f = n => {t.push(n); n < end ? requestAnimationFrame(f) : y({visibility: document.visibilityState, fps: +((t.length - 1) * 1000 / (n - t[0])).toFixed(1)})};
	requestAnimationFrame(f); setTimeout(() => y({visibility: document.visibilityState, fps: 0}), 8000)})`);
try {
	const portFile = path.join(profile, 'DevToolsActivePort');
	while (!fs.existsSync(portFile)) await sleep(200);
	await sleep(1000);
	const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
	const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
	ws = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise(r => ws.addEventListener('open', r));
	ws.addEventListener('message', e => {
		const m = JSON.parse(e.data);
		if (m.id) {
			const p = pending.get(m.id);
			pending.delete(m.id);
			m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
		} else if (m.method?.startsWith('Network.')) lastNet = Date.now();
	});
	await send('Network.enable');
	await send('Page.enable');
	// Size the window so that the viewport is exactly 1280x720
	const {windowId, bounds} = await send('Browser.getWindowForTarget');
	const inner = await evaluate('[innerWidth, innerHeight]');
	await send('Browser.setWindowBounds', {windowId, bounds: {width: bounds.width + 1280 - inner[0], height: bounds.height + 720 - inner[1]}});
	await send('Page.bringToFront');
	const pre = await rafCheck();
	console.log('pre', JSON.stringify(pre));
	if (pre.visibility !== 'visible' || pre.fps < (sync === 'uncapped' ? 1 : 50)) throw new Error('window not ready, nothing measured');
	for (const id of ids.length ? ids : Object.keys(VIEWS)) {
		await send('Page.navigate', {url: 'about:blank'});
		await sleep(1000);
		const url = `https://tiecuo.pages.dev/?nostats=1&debug&day=1&fly${gpu === 'webgl' ? '&gpu=webgl' : ''}#${VIEWS[id]}`;
		const start = Date.now();
		lastNet = start;
		await send('Page.navigate', {url});
		// Loaded: no network traffic for 10 s, at least 30 s after navigation, at most 120 s
		while (Date.now() - start < 120000 && (Date.now() - start < 30000 || Date.now() - lastNet < 10000)) await sleep(1000);
		const row = {id, gpu, sync, loadSeconds: Math.round((Date.now() - start) / 1000), quiet: Date.now() - lastNet >= 10000};
		try {
			row.env = await evaluate(`(async () => {const g = document.createElement('canvas').getContext('webgl2');
				const a = await navigator.gpu?.requestAdapter();
				return {webgl: g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
					webgpu: a ? [a.info.vendor, a.info.architecture, a.info.description].join('|') : null,
					size: [innerWidth, innerHeight, devicePixelRatio], href: location.href, chrome: navigator.userAgent.match(/Chrome\\/[\\d.]+/)[0]}})()`);
			row.raf = await rafCheck();
			const shot = await send('Page.captureScreenshot', {format: 'jpeg', quality: 82});
			fs.writeFileSync(path.join(out, `${id}-${gpu}.jpg`), Buffer.from(shot.data, 'base64'));
			if (row.raf.visibility !== 'visible' || !row.raf.fps) throw new Error('page not drawing, no numbers recorded');
			const logs = await evaluate(`(async () => {const o = [], l = console.log; console.log = (...a) => o.push(a.join(' '));
				try {await ${measure}} finally {console.log = l} return o})()`);
			row.result = JSON.parse(logs[0]);
			row.report = logs[1];
		} catch (e) {
			row.error = String(e.message).slice(0, 400);
		}
		fs.writeFileSync(path.join(out, `${id}-${gpu}-${sync}.json`), JSON.stringify(row, null, 1));
		console.log(JSON.stringify({...row, report: undefined}));
	}
} finally {
	try {
		await send('Browser.close');
	} catch {
		chrome.kill();
	}
}
