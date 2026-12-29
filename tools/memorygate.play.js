// The memory part of the performance gate (tools/perfgate.mjs, issue #786): PLAY= of tools/preview.mjs with MEMORY=1. Stands still until nothing
// more is loaded, then walks to and fro over the same ground. One line `MEMORY {…}`: megabytes by kind, standing and after each lap.
const kinds = (leak = 0) => p.evaluate(leak => {
	// PERFGATE_LEAK: so many megabytes that nobody lets go of, in every lap, to see the gate turn red
	if (leak) (window.leaked ??= []).push(gameDevice.createTexture({size: [512, 512 * leak], format: 'rgba8unorm', usage: 4}));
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
for (let lap = 0; lap < +(process.env.LAPS || 7); lap++) {
	for (const key of ['KeyW', 'KeyS']) {
		await p.keyboard.down(key);
		await p.waitForTimeout(5000);
		await p.keyboard.up(key);
	}
	laps.push(await kinds(+(process.env.PERFGATE_LEAK || 0)));
}
const page = await p.evaluate(() => ({
	engine: frameTiming.renderer?.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2', quality: document.getElementById('frame-meter')?.textContent,
	walks: document.documentElement.classList.contains('is-infect'), lost: Boolean(document.getElementById('start-stop')), partmoor: window.partmoorSource
}));
console.log('MEMORY ' + JSON.stringify({settled, stand, laps, ...page}));
await shot('memory');
