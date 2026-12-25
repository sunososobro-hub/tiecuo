// Pictures of the sample street (/street/) with models and textures from a meshmoor checkout, for places that cannot reach the online library.
//   npm run build && node tools/street-shots.mjs <out folder> [../meshmoor]     needs playwright and Chrome. PHONE=1: a phone held upright. ONLY=<pattern>: just those pictures
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
const [,, out, shelf = '../meshmoor'] = process.argv, build = new URL('../build', import.meta.url).pathname, phone = !!process.env.PHONE;
if (!out) { console.error('usage: node tools/street-shots.mjs <out folder> [meshmoor folder]'); process.exit(1); }
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json'};
// name: x, height of the feet, z, yaw, pitch
const VIEWS = {street: [-17, 0, 1.4, -1.5, .02], edge: [16, 0, 1, -1.2, -.35], feet: [23, 0, 3, -2.2, -.75], behind: [-27, 0, -24, -2.4, -.12], field: [34, 0, 24, .9, -.15], air: [-30, 26, 34, -.75, -.6], top: [10, 68, 0, 0, -1.5]};
const files = {}; (function walk(d) { for (const e of fs.readdirSync(path.join(shelf, d), {withFileTypes: true})) { const f = path.posix.join(d, e.name); if (e.isDirectory()) { if (!e.name.startsWith('.')) walk(f); } else files[f] = f; } })('');
const server = http.createServer((q, r) => { let u = q.url.split('?')[0]; if (u.endsWith('/')) u += 'index.html'; fs.readFile(build + u, (e, b) => { r.writeHead(e ? 404 : 200, {'content-type': TYPES[path.extname(u)] || 'application/octet-stream'}); r.end(b); }); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
const page = await (await browser.newContext(phone ? {viewport: {width: 390, height: 780}, hasTouch: true, isMobile: true} : {viewport: {width: 1100, height: 620}})).newPage(), headers = {'access-control-allow-origin': '*'};
await page.route('https://models.jovenven.com/**', r => { const u = decodeURIComponent(new URL(r.request().url()).pathname); if (u === '/v/main.json') return r.fulfill({json: {files}, headers}); const f = path.join(shelf, u.slice(3)); return fs.existsSync(f) ? r.fulfill({body: fs.readFileSync(f), headers: {...headers, 'content-type': TYPES[path.extname(f)] || 'application/octet-stream'}}) : r.fulfill({status: 404, headers}); });
let bad = 0; page.on('pageerror', e => { bad++; console.log('ERR', e.message); }); page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) { bad++; console.log(m.type(), m.text().slice(0, 900)); } });
await page.goto(`http://127.0.0.1:${server.address().port}/street/`); await page.waitForFunction(() => window.street?.furnished, null, {timeout: 240000, polling: 1000});
await page.evaluate(() => window.street.stop()); await page.waitForTimeout(3000); fs.mkdirSync(out, {recursive: true});
// people: walk = true keeps the player's hands in the picture; `near` stands in front of person number n
const PEOPLE = {hands: {at: [-17, 0, 1.4, -1.5, -.05]}, look_down: {at: [-17, 0, 1.4, -1.5, -.7]}, hands_bitten: {at: [-17, 0, 1.4, -1.5, 0], bitten: true}, hold_bat: {at: [-17, 0, 1.4, -1.5, -.05], hold: '球棒'}, hold_rifle: {at: [-17, 0, 1.4, -1.5, -.05], hold: '步槍'}, hold_cleaver: {at: [-17, 0, 1.4, -1.5, -.05], hold: '菜刀'}, hold_stick: {at: [-17, 0, 1.4, -1.5, -.05], hold: '棍子'}, hold_pistol: {at: [-17, 0, 1.4, -1.5, -.05], hold: '手槍'}, face_bite: {near: 0}, face_two: {near: 1}, arm_bandage: {near: 3, low: true}, arm_cut: {near: 5, low: true}, arm_bite: {near: 0, low: true}, zombie_1: {near: 9}, zombie_2: {near: 10}, zombies: {near: 10, back: 3.4}};
// the story moves on to `time` before these: the careful in masks, one of them going home, the second day
const STORY = {day1_easy: {time: 20, near: 0, side: 2.6}, day1_careful: {time: 100, near: 2, back: 2.4}, mask: {time: 100, near: 4}, returnee: {time: 150, near: 8, back: 1.6}, shut: {time: 200, at: [-17, 0, 1.4, -1.5, .02]}, day2: {time: 262, at: [12, 0, 0, -1.57, 0]}};
const only = process.env.ONLY;
for (const [name, v] of Object.entries({...STORY, ...PEOPLE})) {
	if (only && !name.match(only)) continue;
	const shot = await page.evaluate(v => {
		const {me, crowd, hands} = street; if (v.time) { Object.assign(me, {x: 0, y: 40, z: 0, fly: true}); while (street.story.time < v.time) street.step(.05); } else for (let i = 0; i < 20; i++) street.step(.03);
		if (v.at) { const [x, y, z, yaw, pitch] = v.at; Object.assign(me, {x, y, z, yaw, pitch, fly: false}); if (v.bitten) { street.bitten(); hands.raised = true; } else hands.raised = false; hands.hold(v.hold); for (let i = 0; i < 40; i++) hands.update(.03, 0, me.pitch); }
		else { const p = crowd.people[v.near], d = v.side ?? v.back ?? (v.low ? .95 : .8); Object.assign(me, {x: p.x + Math.sin(p.yaw) * d, z: p.z + Math.cos(p.yaw) * d, y: v.low ? -.5 : p.y - .06 + (p.tall - 1) * 1.6, yaw: p.yaw, pitch: v.low ? -.15 : 0, fly: true}); }
		street.draw(); return document.getElementById('view').toDataURL('image/jpeg', .9); }, v);
	fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(shot.split(',')[1], 'base64')); console.log(name, await page.evaluate(() => street.info.calls), 'draw calls');
}
for (const [name, [x, y, z, yaw, pitch]] of Object.entries(VIEWS)) {
	if (only && !name.match(only)) continue;
	// drawn several times and read back, so the time is the real work and not only the hand-over
	const ms = await page.evaluate(v => { Object.assign(street.me, v, {fly: true}); const c = document.getElementById('view'), gl = c.getContext('webgl2'), one = new Uint8Array(4), go = () => { street.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); }; go(); const t = performance.now(); for (let i = 0; i < 3; i++) go(); return (performance.now() - t) / 3; }, {x, y, z, yaw, pitch});
	const shot = await page.evaluate(() => { street.draw(); return document.getElementById('view').toDataURL('image/jpeg', .9); });
	fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(shot.split(',')[1], 'base64')); console.log(name, Math.round(ms), 'ms on the processor,', await page.evaluate(() => street.info.calls), 'draw calls');
}
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
