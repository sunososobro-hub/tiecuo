// BOARD=1 gets into the train first.
// Photo mode in the running game (#1405): for PLAY= of tools/preview.mjs, with p, shot and out. PHOTO_NAME=<file name>
//   REAL=1 ENGINE=three MESHMOOR=../meshmoor WALK=link QUERY='mode=relax&nostats=1' PLAY=tools/photo.play.js node tools/preview.mjs out green=22.65498,121.47393,5,15,30
const name = process.env.PHOTO_NAME || 'photo';
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) process.exitCode = 1; };
const look = () => p.evaluate(() => {
	const seen = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
	const buttons = [...document.querySelectorAll('button, input[type=range]')].filter(seen);

	return {
		on: document.documentElement.classList.contains('photo-on'), turned: document.documentElement.dataset.pmTurned ?? '', size: [innerWidth, innerHeight],
		strangers: buttons.filter(b => !b.closest('[data-photo]')).length,
		boxes: buttons.filter(b => b.closest('[data-photo]')).map(b => { const r = b.getBoundingClientRect(); return [b.getAttribute('aria-label'), Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; })
	};
});
const press = label => p.evaluate(l => document.querySelector(`button[aria-label="${l}"]`).click(), label);
const checkButtons = (now, what) => {
	const [w, h] = now.size;
	check(now.on && now.strangers === 0, `${what}: nothing of the game on it (${now.strangers})`);
	check(now.boxes.every(([, l, t, r, b]) => l >= 0 && t >= 0 && r <= w && b <= h && Math.min(r - l, b - t) >= 44), `${what}: buttons on the page and big enough ${JSON.stringify(now.boxes)} ${now.size}`);
	check(now.boxes.every(([, l, t, r, b], i) => now.boxes.slice(i + 1).every(([, l2, t2, r2, b2]) => r <= l2 || r2 <= l || b <= t2 || b2 <= t)), `${what}: no button over another`);
};
const take = async file => {
	await press('按快門');
	await p.waitForFunction(() => document.querySelector('[data-photo] img')?.naturalWidth > 0, null, {timeout: 300000});
	const data = await p.evaluate(async () => {
		const image = document.querySelector('[data-photo] img'), c = document.createElement('canvas');
		c.width = image.naturalWidth; c.height = image.naturalHeight;
		const g = c.getContext('2d'); g.drawImage(image, 0, 0);
		const d = g.getImageData(0, 0, c.width, c.height).data; let low = 255, high = 0;
		for (let i = 0; i < d.length; i += 4000) { low = Math.min(low, d[i + 1]); high = Math.max(high, d[i + 1]); }
		return {url: c.toDataURL('image/png'), low, high, size: [c.width, c.height]};
	});
	fs.writeFileSync(`${out}/${file}.png`, Buffer.from(data.url.split(',')[1], 'base64'));
	check(data.high - data.low > 60, `${file}: a picture and not one flat colour (${data.low} to ${data.high}), ${data.size}`);
};
const fs = process.getBuiltinModule('node:fs');

// BOARD=1: into the train that waits at the platform (QUERY=train=guandu)
if (process.env.BOARD) {
	await p.waitForFunction(() => [...document.querySelectorAll('[data-action=E]')].some(b => !b.hidden && b.textContent.includes('上車')), null, {timeout: 400000}).catch(() => check(false, 'no train to get into'));
	await p.keyboard.press('KeyE');
	await p.waitForTimeout(30000);
}
await shot(`${name}-0-before`);
const before = await p.evaluate(() => location.hash);
await press('拍照');
await p.waitForFunction(() => document.documentElement.classList.contains('photo-on'), null, {timeout: 120000});
await p.waitForTimeout(8000);
checkButtons(await look(), name);
await shot(`${name}-1-scenery`);
await p.evaluate(() => { const z = document.querySelector('[data-photo] input'); z.value = '0.8'; z.dispatchEvent(new Event('input', {bubbles: true})); });
await p.waitForTimeout(6000);
await shot(`${name}-2-closer`);
await take(`${name}-3-kept`);
checkButtons(await look(), `${name}, with the picture`);
await shot(`${name}-4-answers`);
await p.keyboard.press('Escape');
check((await look()).on, 'Escape puts the picture away first');
await p.keyboard.press('Escape');
await p.waitForTimeout(4000);
const after = await look();
check(!after.on && after.strangers > 0, 'and then photo mode: the game is back');
console.log('address', before, await p.evaluate(() => location.hash));
await shot(`${name}-5-after`);
