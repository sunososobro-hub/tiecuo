// Run in tools/preview.mjs with the same build and either Meshmoor snapshot.
// Only actual rendered animation frames are sampled; do not use NODRAW.
const result = await p.evaluate(async () => {
	const stamps = [];
	await new Promise(resolve => {
		const frame = t => {
			stamps.push(t);
			if (stamps.length >= 16) resolve();
			else requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	});
	const frames = stamps.slice(1).map((t, i) => t - stamps[i]);
	return {frames, fps: 1000 * frames.length / frames.reduce((a, b) => a + b, 0),
		adapter: window.a4Adapter, webgl: window.a4WebGL, requests: window.a4Requests,
		report: window.frameMeter?.report};
});
console.log('A4_MAP ' + JSON.stringify(result));
