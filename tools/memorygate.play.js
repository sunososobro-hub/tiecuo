// The memory part of the performance gate (tools/perfgate.mjs, issue #786): PLAY= of tools/preview.mjs with MEMORY=1. Stands still until nothing
// more is loaded, then walks to and fro over the same ground. One line `MEMORY {…}`: megabytes by kind, standing and after each lap.
// Small sheets laid on somebody's skin while playing (#970): each takes tens of milliseconds, the faces are made before the game
await p.evaluate(() => {
	const {wearOn} = Partmoor;
	window.skinSheets = 0;
	Partmoor.wearOn = (...args) => { window.skinSheets++; return wearOn(...args); };
});
const kinds = (leak = 0) => p.evaluate(leak => {
	// PERFGATE_LEAK: so many megabytes that nobody lets go of, in every lap, to see the gate turn red
	if (leak) (window.leaked ??= []).push(gameDevice.createTexture({size: [512, 512 * leak], format: 'rgba8unorm', usage: 4}), gameDevice.createBuffer({size: leak * 1048576, usage: GPUBufferUsage.VERTEX}));
	const {kinds: k} = memoryTable(0);
	return {textures: k['貼圖'] ?? 0, geometry: k['幾何和緩衝'] ?? 0, targets: k['離屏圖'] ?? 0};
}, leak);
const sum = k => k.textures + k.geometry + k.targets;
const start = Date.now();
let stand = await kinds(), since = Date.now();
while (Date.now() - since < 12000 && Date.now() - start < 120000) {
	await p.waitForTimeout(2000);
	const now = await kinds();
	if (Math.abs(sum(now) - sum(stand)) > 0.5) since = Date.now();
	stand = now;
}
const settled = Math.round((Date.now() - start) / 1000), laps = [];
// Stutters (issue #901): what is written each frame while standing, then what walking builds and uploads inside frames
const hitches = () => p.evaluate(() => window.hitches?.());
// PERFGATE_HITCH: so many KB written in every frame and one program built inside a frame, to see the gate turn red
if (process.env.PERFGATE_HITCH) await p.evaluate(kb => {
	const buffer = gameDevice.createBuffer({size: kb * 1024, usage: GPUBufferUsage.COPY_DST}), data = new Uint8Array(kb * 1024);
	const write = () => { gameDevice.queue.writeBuffer(buffer, 0, data); requestAnimationFrame(write); };
	write();
	setTimeout(() => gameDevice.createComputePipeline({layout: 'auto', compute: {module: gameDevice.createShaderModule({code: '@compute @workgroup_size(1) fn main() {}'})}}), 1000);
}, +process.env.PERFGATE_HITCH);
await hitches();
await p.waitForTimeout(10000);
const standing = await hitches();
// Where the player is: the game's own actions, found through React, as tools/phone-drive.play.js does
const where = () => p.evaluate(() => {
	if (!window.gameActions) for (const e of document.querySelectorAll('*')) {
		const k = Object.keys(e).find(k => k.startsWith('__reactContainer$')), todo = k ? [e[k]] : [];
		while (todo.length && !window.gameActions) {
			const f = todo.pop(); if (!f) continue;
			const v = f.memoizedProps?.value; if (v && typeof v.getControlsStateHash === 'function') window.gameActions = v;
			todo.push(f.sibling, f.child);
		}
	}
	return gameActions.getControlsStateHash().replace('#', '').split(',').slice(0, 2).map(Number);
});
const Metres = +(process.env.METRES || 8), origin = await where();
const gone = async () => { const [lat, lon] = await where(); return Math.hypot((lat - origin[0]) * 111320, (lon - origin[1]) * 101000); };
for (let lap = 0; lap < +(process.env.LAPS || 7); lap++) {
	// A fixed distance, not a fixed time (issue #937): a faster machine got farther in the same time and saw more
	for (const [key, to] of [['KeyW', Metres], ['KeyS', 0]]) {
		await p.keyboard.down(key);
		const until = Date.now() + 40000;
		let gap = Math.abs(await gone() - to), best = gap;
		// stops on getting there, on passing it, or after a while against a wall
		while (gap > 0.3 && gap <= best + 0.3 && Date.now() < until) {
			await p.waitForTimeout(100);
			best = Math.min(best, gap);
			gap = Math.abs(await gone() - to);
		}
		await p.keyboard.up(key);
		console.log(`WALKED ${lap} ${key} ${(await gone()).toFixed(1)} m`);
	}
	laps.push(await kinds(+(process.env.PERFGATE_LEAK || 0)));
}
const walking = await hitches();
const skinSheets = await p.evaluate(() => window.skinSheets);
const page = await p.evaluate(() => ({
	engine: frameTiming.renderer?.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2', quality: document.getElementById('frame-meter')?.textContent,
	walks: document.documentElement.classList.contains('is-infect'), lost: Boolean(document.getElementById('start-stop')), partmoor: window.partmoorSource
}));
console.log((await p.evaluate(() => meshTable())).map(r => 'TOP mesh ' + r).join('\n'));
console.log('TOP ' + (await p.evaluate(() => memoryTable(400).top.filter(r => r.includes('幾何')).slice(0, 60).join('\nTOP '))));
console.log('MEMORY ' + JSON.stringify({settled, stand, laps, standing, walking, skinSheets, ...page}));
await shot('memory');
