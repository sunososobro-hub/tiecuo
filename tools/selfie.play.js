// The selfie in the running game (#1405): for PLAY= of tools/preview.mjs with CAMERA=<film.mjpeg>. PHOTO_NAME=<file name>; BOARD=1 gets into the train first; FIGURE=1: also with the figure of the game
const fs = process.getBuiltinModule('node:fs');
const name = process.env.PHOTO_NAME || 'selfie';
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) process.exitCode = 1; };
const press = label => p.evaluate(l => document.querySelector(`button[aria-label="${l}"]`).click(), label);
// one version each: the quick cut, and for the photo what runs the careful one and the model of it
const Files = ['npm/@mediapipe/selfie_segmentation@0.1.1675465747/', 'gh/sunososobro-hub/partmoor@c77c42869ab731ed39ffdc4783cd83f4885dc870/dist/portrait.js', 'npm/onnxruntime-web@1.22.0/dist/', 'npm/@newbiecheng/no996-models-vision@0.2.0/models/'].map(f => `https://cdn.jsdelivr.net/${f}`);
const sent = [];
p.on('request', r => { if (r.method() !== 'GET' || Files.some(f => r.url().startsWith(f))) sent.push([r.method(), r.url(), (r.postData() ?? '').length]); });
await p.evaluate(() => {
	window.cameras = [];
	const {mediaDevices} = navigator, get = mediaDevices.getUserMedia.bind(mediaDevices);
	mediaDevices.getUserMedia = async wanted => { const stream = await get(wanted); cameras.push(...stream.getTracks()); return stream; };
});
const cameras = () => p.evaluate(() => [cameras.length, cameras.filter(t => t.readyState === 'live').length]);
const checkButtons = async what => {
	const {size: [w, h], boxes, strangers} = await p.evaluate(() => {
		const seen = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
		const all = [...document.querySelectorAll('button, input[type=range]')].filter(seen);

		return {size: [innerWidth, innerHeight], strangers: all.filter(b => !b.closest('[data-photo]')).length, boxes: all.map(b => { const r = b.getBoundingClientRect(); return [b.getAttribute('aria-label'), ...[r.left, r.top, r.right, r.bottom].map(Math.round)]; })};
	});
	check(strangers === 0 && boxes.every(([, l, t, r, b]) => l >= 0 && t >= 0 && r <= w && b <= h && Math.min(r - l, b - t) >= 44), `${what}: on the page and big enough ${JSON.stringify(boxes)}`);
	const over = boxes.flatMap(([n, l, t, r, b], i) => boxes.slice(i + 1).filter(([, l2, t2, r2, b2]) => !(r <= l2 || r2 <= l || b <= t2 || b2 <= t)).map(([m]) => `${n} / ${m}`));
	check(over.length === 0, `${what}: no button over another ${over}`);
};
const take = async file => {
	const from = Date.now();
	await press('按快門');
	console.log('while the photo is made one reads:', await p.evaluate(() => document.querySelector('[data-photo] [role=status]')?.textContent));
	await p.waitForFunction(() => document.querySelector('[data-photo] img')?.naturalWidth > 0, null, {timeout: 300000});
	console.log(`${file}: seconds from the shutter to the photo, software drawing: ${(Date.now() - from) / 1000}`);
	const url = await p.evaluate(async () => { const b = await (await fetch(document.querySelector('[data-photo] img').src)).blob(); return new Promise(y => { const r = new FileReader(); r.onload = () => y(r.result); r.readAsDataURL(b); }); });
	fs.writeFileSync(`${out}/${file}.png`, Buffer.from(url.split(',')[1], 'base64'));
};

if (process.env.BOARD) {
	await p.waitForFunction(() => [...document.querySelectorAll('[data-action=E]')].some(b => !b.hidden && b.textContent.includes('上車')), null, {timeout: 400000}).catch(() => check(false, 'no train to get into'));
	await p.keyboard.press('KeyE');
	await p.waitForTimeout(30000);
}

await press('拍照');
await p.waitForFunction(() => document.documentElement.classList.contains('photo-on'), null, {timeout: 120000});
await p.waitForTimeout(5000);
await checkButtons(`${name}, scenery`);
check(sent.every(([method]) => method !== 'GET') && (await cameras())[0] === 0, 'nothing of the selfie is fetched or asked before the press');
await press('自拍');
await p.waitForTimeout(500);
await shot(`${name}-1-notice`);
check((await cameras())[0] === 0, 'first it is said what happens to the picture');
await press('知道了，開鏡頭');
await p.waitForFunction(() => cameras.length > 0, null, {timeout: 120000});
await p.waitForTimeout(+(process.env.SELFIE_WAIT || 60000));
await checkButtons(`${name}, selfie`);
await shot(`${name}-2-selfie`);
await press('調整');
await p.waitForTimeout(3000);
await checkButtons(`${name}, adjusting`);
await shot(`${name}-3-adjust`);
await press('調整');
await take(`${name}-4-kept`);
await shot(`${name}-5-answers`);
await p.keyboard.press('Escape');

if (process.env.FIGURE) {
	await press('角色入鏡');
	await p.waitForTimeout(25000);
	await take(`${name}-6-figure`);
	await p.keyboard.press('Escape');
}

const fps = await p.evaluate(() => new Promise(y => { let n = 0; const from = performance.now(), f = () => performance.now() - from > 5000 ? y(n / 5) : (n++, requestAnimationFrame(f)); f(); }));
console.log('frames a second with the selfie on, software drawing:', fps);
await p.keyboard.press('Escape');
await p.waitForTimeout(2000);
const [all, live] = await cameras();
check(all === 1 && live === 0, `the camera is off after leaving (${live} of ${all})`);
console.log('sent', JSON.stringify(sent.map(([m, u, n]) => [m, u.split('?')[0].slice(0, 110), n])));
const strange = sent.filter(([m, u]) => m === 'GET' && !Files.some(f => u.startsWith(f)));
check(strange.length === 0 && Files.every(f => sent.some(([, u]) => u.startsWith(f))), 'only the files of the one version came, those of the careful cut too');
check(!sent.some(([m, , n]) => m !== 'GET' && n > 20000), 'nothing as big as a picture went out');
await shot(`${name}-7-after`);
