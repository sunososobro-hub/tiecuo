// Actual map instance distance changes, same camera center, on the local preview.
const results = [];
for (const distance of [50, 160, 350, 160, 50]) {
	const data = await p.evaluate(async distance => {
		const marks = [];
		const counts = [];
		const begin = performance.now();
		location.hash = '24.91370,121.14570,28,0,' + distance;
		await new Promise(done => {
			const take = () => {
				marks.push(performance.now());
				counts.push(JSON.parse(JSON.stringify(window.a4Instances ?? {})));
				if (marks.length >= 16) done();
				else requestAnimationFrame(take);
			};
			requestAnimationFrame(take);
		});
		return {distance, firstFrameMs: marks[0]-begin, frames: marks.slice(1).map((t,i)=>t-marks[i]), counts,
			adapter:window.a4Adapter,webgl:window.a4WebGL, requests:window.a4Requests};
	},distance);
	results.push(data);
	await shot('distance-'+results.length+'-'+distance);
}
console.log('A4_PILOT '+JSON.stringify(results));
