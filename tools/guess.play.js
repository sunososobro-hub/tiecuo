// Plays 「猜地點」 (#1100) from its start page, for tools/preview.mjs: a picture of each place, of the map and of the answer, how long each
// question took to load, and what it asks memory for after each (MEMORY=1). Also looks for the answer in what is shown before the guess.
//   MENU=1 REAL=1 QUERY=guess NO_SHOTS=1 ENTER=tools/guess.play.js node tools/preview.mjs <folder>
// GAMES=6 plays so many. NODRAW=1 loads faster: it draws for the pictures only. BOARD=1 answers for the list with functions/api/board.js
const need = process.getBuiltinModule('node:module').createRequire(process.cwd() + '/');
const fs = need('fs'), out = process.argv[2], phone = Boolean(process.env.PHONE);
const towns = JSON.parse(fs.readFileSync('src/resources/taiwanTowns.json', 'utf8')).objects.towns.geometries.map(one => one.properties);
const text = () => p.locator('.guess-root').innerText();
const shot = name => p.screenshot({path: `${out}/${name}.png`, timeout: 600000});
const until = words => p.waitForFunction(w => w.some(one => document.querySelector('.guess-root')?.innerText.includes(one)), words, {timeout: 1800000, polling: 100});
const press = name => p.locator('.guess-root').getByRole('button', {name, exact: true}).click({timeout: 300000});
const draw = on => p.evaluate(async isOn => {
	if (!isOn) { window.drawNow = false; return; }
	window.drawNow = true;
	for (let i = 0; i < 2; i++) await new Promise(done => requestAnimationFrame(done));
}, on);
const saved = () => p.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key).length])));
const say = (ok, ...what) => { console.log(ok ? 'OK ' : 'BAD', ...what); if (!ok) process.exitCode = 1; };

if (process.env.BOARD) {
	const {DatabaseSync} = need('node:sqlite');
	need('esbuild').buildSync({entryPoints: ['functions/api/board.js'], bundle: true, format: 'cjs', platform: 'node', outfile: `${out}/board.cjs`});
	const {onRequest} = need(need('path').resolve(out, 'board.cjs')), sqlite = new DatabaseSync(':memory:');
	const exec = (sql, a) => sqlite.prepare(sql).all(Object.fromEntries([...sql.matchAll(/\?(\d+)/g)].map(m => ['?' + m[1], a[m[1] - 1]])));
	const statement = (sql, a = []) => ({sql, a, bind: (...b) => statement(sql, b), run: async () => exec(sql, a), all: async () => ({results: exec(sql, a)})});
	const env = {BOARD: {prepare: statement, batch: async list => list.forEach(one => exec(one.sql, one.a))}};
	await p.context().route('**/api/board*', async r => {
		const q = r.request(), answer = await onRequest({env, request: new Request(q.url(), {method: q.method(), body: q.postData() ?? undefined})});
		const body = await answer.text();
		console.log('board', q.postData()?.replace(/[0-9a-f]{32}/, '…') ?? 'GET', answer.status, body.slice(0, 160));
		await r.fulfill({status: answer.status, body, contentType: 'application/json'});
	});
	// a driven browser is kept off the list
	await p.evaluate(() => Object.defineProperty(navigator, 'webdriver', {get: () => false}));
}

await shot('start');
const before = await saved();
let began = Date.now(), n = 0;
await p.locator('[data-stat=guess-start]').click({timeout: 300000});

for (let game = 0; game < +(process.env.GAMES || 1); game++) {
	for (let round = 1; round <= 5; round++) {
		await until(['記住這裡', '走走看看', '載不下來']);
		const seconds = (Date.now() - began) / 1000, name = String(++n).padStart(2, '0');

		if ((await text()).includes('載不下來')) {
			say(false, name, 'nothing found');
			await p.screenshot({path: `${out}/${name}-failed.png`});
			return;
		}

		if (process.env.NODRAW) await draw(true);
		await shot(`${name}-look`);
		if (n === 1) {
			// one may look about: by a finger on a phone, by the mouse else
			const {width, height} = p.viewportSize(), from = [width * 0.7, height * 0.5], to = [width * 0.35, height * 0.5];
			if (phone) {
				const cdp = await p.context().newCDPSession(p), touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: points.map(([x, y]) => ({x, y}))});
				await touch('touchStart', [from]);
				for (let i = 1; i <= 5; i++) await touch('touchMove', [[from[0] + (to[0] - from[0]) * i / 5, from[1]]]);
				await touch('touchEnd', []);
			} else {
				await p.mouse.move(...from);
				await p.mouse.down();
				await p.mouse.move(...to, {steps: 5});
				await p.mouse.up();
			}
			if (process.env.NODRAW) await draw(true);
			await shot(`${name}-turned`);
			say(await p.evaluate(() => /記住這裡|走走看看/.test(document.querySelector('.guess-root').innerText)), 'turned while the time still ran');
		}
		if (process.env.NODRAW) await draw(false);
		const seen = await p.evaluate(() => ({
			url: location.href, title: document.title, body: [...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && !e.children.length && e.textContent.trim()).map(e => e.textContent).join(' ')
		}));
		await until(['確定']);
		const box = await p.locator('.guess-root canvas').boundingBox();
		await p.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.45);
		await p.waitForFunction(() => [...document.querySelectorAll('.guess-root button')].some(b => b.textContent === '確定' && !b.disabled));
		if (n <= 2) await shot(`${name}-guess`);
		await press('確定');
		began = Date.now();
		await until(['命中率']);
		await p.waitForTimeout(500);
		if (n <= 2) await shot(`${name}-answer`);
		const told = (await text()).match(/在(\S+)\s+差 (\S+ \S+)/), place = told[1];
		const [county, town] = towns.find(([c, t]) => c + t === place);
		const leaks = [seen.url, seen.title, seen.body].some(one => one.includes(town) || one.includes(county) || /\d{2,3}\.\d{3,}/.test(one));
		const memory = process.env.MEMORY ? await p.evaluate(() => memoryTable().kinds) : null;
		const heap = await p.evaluate(() => Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576));
		say(!leaks, name, place, `loaded in ${seconds.toFixed(1)} s`, `heap ${heap} MB`, memory ? JSON.stringify(memory) : '', leaks ? JSON.stringify(seen) : '');
		await press(round < 5 ? '下一題' : '看總成績');
	}

	await until(['再玩一局']);
	await p.waitForTimeout(3000);
	await shot(`done-${game + 1}`);
	console.log((await text()).replace(/\s+/g, ' '));
	const names = p.locator('.guess-root form input');

	if (await names.count()) {
		await names.fill('測試員');
		await names.press('Enter');
		await p.waitForTimeout(1500);
		await shot(`named-${game + 1}`);
		console.log((await text()).replace(/\s+/g, ' '));
	}

	began = Date.now();
	if (game + 1 < +(process.env.GAMES || 1)) await press('再玩一局');
}

console.log('kept before', before, 'after', await saved());
