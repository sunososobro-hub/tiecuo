// The memory part of the performance gate with the models of the live site (tools/perfgate.mjs, issue #883): PLAY= of tools/preview.mjs with
// MEMORY=1, LIBRARY=1 and PROBE=tools/perfgate-probe.js. A model takes memory once it is drawn, so what is drawn has to be the same in every
// run (#1067): 16 of the living, one of each look, are held still before the camera at eight fixed places around the middle of the game, and the
// houses there load their furniture. Walking up to whoever was alive just then gave 321 to 407 MB for the same code. One line `MEMORY {…}`:
// the largest total seen in megabytes, by kind.
const kinds = () => p.evaluate(() => {
	const {kinds: k} = memoryTable(0);
	return {textures: k['貼圖'] ?? 0, geometry: k['幾何和緩衝'] ?? 0, targets: k['離屏圖'] ?? 0};
});
const sum = k => k.textures + k.geometry + k.targets;
let most = await kinds();
const look = async () => {
	const now = await kinds();
	const changed = Math.abs(sum(now) - sum(most)) > 0.5;
	if (sum(now) > sum(most)) most = now;
	return changed;
};
const settle = async (quiet, atMost) => {
	const start = Date.now();
	let since = start;
	while (Date.now() - since < quiet && Date.now() - start < atMost) {
		await p.waitForTimeout(2000);
		if (await look()) since = Date.now();
	}
};
await settle(12000, 90000);
// On a busy machine the game itself may begin later than the pictures are there (mapmoor#214)
await p.waitForFunction(() => window.__qa?.game, null, {timeout: 120000, polling: 500});
// The rules of the game move people, scare them and put new ones on the street: all of that is written over in every frame
await p.evaluate(() => {
	const {game} = window.__qa, people = Array.from({length: 16}, () => ({}));
	window.pinned = {at: null};
	const hold = () => {
		const {at} = window.pinned;
		if (at) {
			// four rows of four, west of the player, looking at them
			people.forEach((one, i) => Object.assign(one, {
				x: at.x - 5 - 3 * Math.floor(i / 4), z: at.z + (i % 4 - 1.5) * 2, look: i, heading: Math.PI / 2, walking: false, phase: 0,
				mood: 'calm', startle: 0, think: 9, safe: 0, ran: 0, goal: null, mind: 9, pace: 1
			}));
			game.humans.length = 0;
			game.humans.push(...people);
		}
		requestAnimationFrame(hold);
	};
	hold();
});
let visits = 0;
for (let i = 0; i < 8; i++) {
	visits += await p.evaluate(i => {
		const {place, game} = window.__qa, c = place.controls;
		// 30 and 60 map units from the middle, all round
		const angle = i * Math.PI / 4, far = 30 * (i % 2 + 1);
		const at = {x: game.centre.x + Math.sin(angle) * far, z: game.centre.z + Math.cos(angle) * far};
		window.pinned.at = at;
		c.stepTo(at.x, at.z);
		// looking west
		const turn = -Math.PI / 2 - c.walkYaw;
		c.turnView(Math.atan2(Math.sin(turn), Math.cos(turn)), 0);
		return 1;
	}, i);
	await settle(8000, 30000);
}
await settle(12000, 60000);
const page = await p.evaluate(() => ({
	engine: frameTiming.renderer?.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2', lost: Boolean(document.getElementById('start-stop')),
	partmoor: window.partmoorSource, came: window.libraryFiles.came, failed: window.libraryFiles.failed.slice(0, 5)
}));
console.log('MEMORY ' + JSON.stringify({most, visits, ...page}));
await shot('memory-online');
