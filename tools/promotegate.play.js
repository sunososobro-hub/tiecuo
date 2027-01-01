// What tools/promotegate.mjs does in the game (PLAY= of tools/preview.mjs, issue #993). Two of these run at once, the live version and the new
// one, and take turns through files in GATE_TURNS, so that whatever slows the machine down slows both.
const fs = process.getBuiltinModule('node:fs');
const {GATE_TURNS: folder, GATE_ME: me} = process.env, rounds = +(process.env.GATE_ROUNDS || 4), other = me === 'live' ? 'next' : 'live';
const tell = name => fs.writeFileSync(`${folder}/${name}`, '');
const wait = async (name, minutes = 14) => {
	const until = Date.now() + minutes * 60000;
	while (!fs.existsSync(`${folder}/${name}`)) {
		if (Date.now() > until || fs.existsSync(`${folder}/${other}-gone`)) throw new Error(`${me}: ${other} never got to ${name}`);
		await new Promise(done => setTimeout(done, 100));
	}
};
const kinds = () => p.evaluate(() => {
	const {kinds: k} = memoryTable(0);
	return {textures: k['貼圖'] ?? 0, geometry: k['幾何和緩衝'] ?? 0, targets: k['離屏圖'] ?? 0};
});
const sum = k => k.textures + k.geometry + k.targets;
// The same street corner, eight of the living in two rows and four of the dead in front of the eyes: every look there is, near enough for the
// finest model. Put there again before every frame, as they would walk off
await p.waitForFunction(() => window.__qa?.game?.humans.length > 0, null, {timeout: 240000, polling: 500});
// The game begins without any dead but the player: some are let in, as after the first bites
await p.waitForFunction(() => { const {game, island} = window.__qa; island?.dead.fill(2); return game.turned.length > 0; }, null, {timeout: 120000, polling: 500});
await p.evaluate(() => {
	const {__qa: qa} = window;
	window.gatePose = () => {
		const {humans, turned} = qa.game, {x, z} = window.gateSpot;
		while (humans.length < 8) humans.push({...humans[0]});
		while (turned.length < 4) turned.push({...turned[0]});
		humans.length = 8;
		turned.length = 4;
		const put = (one, i, ahead, wide) => Object.assign(one, {x: x - ahead, z: z + wide, look: i, heading: Math.PI / 2, held: undefined, down: undefined, walking: false, rising: 0});
		humans.forEach((one, i) => put(one, i, 4 + (i >> 2) * 2, (i % 4 - 1.5) * 1.3));
		turned.forEach((one, i) => put(one, i, 8.5, (i % 4 - 1.5) * 1.3));
	};
});
await p.evaluate(() => {
	const {me, place: {controls: c}} = window.__qa;
	window.gateSpot = {x: me.x, z: me.z};
	const turn = Math.PI - c.walkYaw;
	c.turnView(Math.atan2(Math.sin(turn), Math.cos(turn)), 0.35);
	const again = () => { if (!window.gateHeld) { gatePose(); requestAnimationFrame(again); } };
	again();
});

// Until nothing more is loaded
const start = Date.now();
let memory = await kinds(), files = 0, since = start;
while (Date.now() - since < 12000 && Date.now() - start < 150000) {
	await p.waitForTimeout(2000);
	const now = await kinds(), came = await p.evaluate(() => libraryFiles.came.length);
	if (Math.abs(sum(now) - sum(memory)) > 0.5 || came !== files) since = Date.now();
	memory = now;
	files = came;
}
console.log(`settled ${since > start}, ${Math.round((Date.now() - start) / 1000)} s`);

const step = (frames, isDrawn) => p.evaluate(([n, isDrawn]) => { window.drawNow = isDrawn; return gateStep(n, gatePose); }, [frames, isDrawn]);
await p.evaluate(() => { window.gateHeld = true; gateHold(); });
await step(64, false);
await step(2, true);
tell(`${me}-ready`);
await wait(`${other}-ready`);
const rows = [];
for (let round = 0; round < rounds; round++) {
	// live, next, next, live, …: what gets slower or faster with time does so for both
	const isFirst = (me === 'live') === (round % 2 === 0);
	if (!isFirst) await wait(`${other}-${round}`);
	else if (round) await wait(`${other}-${round - 1}`);
	// Drawn by the processor, which stands in for the graphics card; and what our own code takes alone. Shadows are drawn anew in some frames
	// only, in a round of eight
	rows.push({drawn: await step(8, true), code: await step(64, false)});
	tell(`${me}-${round}`);
}
await step(1, true);
memory = await kinds();
const page = await p.evaluate(() => ({
	engine: frameTiming.renderer?.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2', lost: Boolean(document.getElementById('start-stop')),
	partmoor: window.partmoorSource, came: libraryFiles.came, failed: libraryFiles.failed, looks: window.__qa.looks, spot: window.gateSpot
}));
await p.addStyleTag({content: 'body *{visibility:hidden!important}body canvas{visibility:visible!important}body [class*=adar],body [class*=ap] canvas{display:none!important}'});
await shot(`gate-${me}`);
const top = await p.evaluate(() => meshTable().map(r => 'mesh ' + r));
console.log('GATE ' + JSON.stringify({top, rows, memory, ...page}));
