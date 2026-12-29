// The memory part of the performance gate with the models of the live site (tools/perfgate.mjs, issue #883): PLAY= of tools/preview.mjs with
// MEMORY=1, LIBRARY=1 and PROBE=tools/perfgate-probe.js. Stands beside one of the living after another, so that the people, the houses around
// them and their furniture are loaded. One line `MEMORY {…}`: the largest total seen in megabytes, by kind.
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
let visits = 0;
for (let i = 0; i < 8; i++) {
	visits += await p.evaluate(i => {
		const {place, game} = window.__qa;
		const free = game.humans.filter(one => !one.held), one = free[i % free.length], c = place.controls;
		if (!one) return 0;
		// three map units to the east of them, looking back west at them
		c.stepTo(one.x + 3, one.z);
		const turn = Math.PI - c.walkYaw;
		c.turnView(Math.atan2(Math.sin(turn), Math.cos(turn)), 0);
		return 1;
	}, i);
	await p.waitForTimeout(6000);
	await look();
}
await settle(12000, 60000);
const page = await p.evaluate(() => ({
	engine: frameTiming.renderer?.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2', lost: Boolean(document.getElementById('start-stop')),
	partmoor: window.partmoorSource, came: window.libraryFiles.came, failed: window.libraryFiles.failed.slice(0, 5)
}));
console.log('MEMORY ' + JSON.stringify({most, visits, ...page}));
await shot('memory-online');
