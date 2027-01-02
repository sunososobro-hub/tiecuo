// Pictures of a crash (#1408): rides off the road into what stands there, and looks at the moments after it. The clock stands still between them.
//   REAL=1 WALK=link NODRAW=1 STEP=33 MESHMOOR=../meshmoor GPU=webgl QUERY='mode=relax&ride=moto&nostats=1' PROBE=tools/systems-probe.js PLAY=tools/moto-crash.play.js node tools/preview.mjs <folder> run=24.84887,121.33440,5,330,0
// CRASH_AT='lat,lon,heading ...' (heading as in drive: radians, 0 north... to +x), CRASH_SPEED=20 m/s, MOMENTS='0 0.2 0.5 0.9 1.4 2.2' seconds after it. BLIND=1 only tells. Told: how far the camera is from the body, and above the ground
const E = process.env, moments = (E.MOMENTS || '-0.1 0.1 0.4 0.8 1.4 2.2').split(' ').map(Number), places = (E.CRASH_AT || '24.84887,121.33440').split(' ').map(one => one.split(',').map(Number));
await p.waitForFunction(() => window.gameSystems?.ride?.driven && window.gameSystems.street.nearLanes.length, null, {timeout: 900000});
await p.waitForTimeout(8000); if (!E.BLIND) { await p.evaluate(() => { window.drawNow = true; }); await p.waitForTimeout(+(E.SETTLE || 60000)); }
const step = ms => p.evaluate(ms => new Promise(y => { stepClock(ms); let n = 0; const f = () => ++n < 3 ? requestAnimationFrame(f) : y(); requestAnimationFrame(f); }), ms);
// only what is in a picture is drawn
const look = async name => { if (E.BLIND) return; await p.evaluate(() => { window.drawNow = true; }); await step(0); await shot(name); await p.evaluate(() => { window.drawNow = false; }); };
await step(0); await p.evaluate(() => { window.drawNow = false; });
for (const [n, [lat, lon]] of places.entries()) {
	// the first way off the road that ends in a crash, tried without drawing
	const ready = await p.evaluate(async ([lat, lon, speed]) => {
		const {ride, controls, street} = window.gameSystems, nav = controls.freeNavigator, R = 20037508.342789244, scale = nav.ride?.scale ?? ride.scale, owned = ride.owned.at(-1);
		if (nav.thrown) nav.standUp(); if (!nav.ride) ride.getIn(owned); if (!nav.isThirdPerson) nav.toggleThirdPerson();
		const at = [Math.log(Math.tan((90 + lat) * Math.PI / 360)) / Math.PI * R, lon / 180 * R]; const all = [];
		for (const {road: {points}} of street.nearLanes) for (let i = 1; i < points.length; i++) { const [a, b] = [points[i - 1], points[i]], away = Math.hypot(a[0] - at[0], a[1] - at[1]); if (away < 150 * scale) all.push({away, a, h: Math.atan2(b[0] - a[0], b[1] - a[1])}); }
		for (const {a, h: along} of all.sort((a, b) => a.away - b.away)) for (const off of [0.5, -0.5, 0.7, -0.7, 0.9, -0.9]) {
			const h = along + off;
			for (let m = 0; m < 25; m += 0.2) {
				if (nav.getDepth(a[0] + Math.sin(h) * m * scale, a[1] + Math.cos(h) * m * scale, 0.35 * scale) <= 0.1 * scale) continue;
				if (m < 4) break;
				const from = Math.max(0, m - 9) * scale; Object.assign(owned.pose, {x: a[0] + Math.sin(h) * from, z: a[1] + Math.cos(h) * from, heading: h, speed, slide: 0, lean: 0, leanRate: 0, steer: 0, spin: 0, push: 0}); ride.getIn(owned);
				return {off, metres: +m.toFixed(1)};
			}
		}
		return null;
	}, [lat, lon, +(E.CRASH_SPEED || 20)]);
	console.log('place', n + 1, JSON.stringify(ready)); if (!ready) continue;
	const keep = () => p.evaluate(speed => { const nav = window.gameSystems.controls.freeNavigator; if (nav.ride) nav.ride.state.speed = Math.max(nav.ride.state.speed, speed); return Boolean(nav.thrown); }, +(E.CRASH_SPEED || 20));
	if (moments[0] < 0) { await step(33); await look(`crash${n + 1}-riding`); }
	let t = 0, thrown = false; for (let i = 0; i < 60 && !(thrown = await keep()); i++) await step(33);
	console.log(thrown ? 'thrown off' : 'not thrown off');
	for (const moment of moments.filter(m => m >= 0)) { while (t < moment) { await step(33); t += 0.033; }
		console.log(moment, 's', JSON.stringify(await p.evaluate(() => { const nav = window.gameSystems.controls.freeNavigator, {camera, thrown} = nav, s = thrown?.scale ?? 1, c = camera.position, g = window.gameSystems.terrain.terrainHeightProvider.getHeightGlobalInterpolated(c.x, c.z, true), one = window.gameSystems.ride.owned.at(-1); return {toBody: thrown && +(Math.hypot(c.x - thrown.x, c.y - thrown.hips, c.z - thrown.z) / s).toFixed(2), aboveGround: +((c.y - g) / s).toFixed(2), bikeToBody: thrown && +(Math.hypot(one.pose.x - thrown.x, one.pose.z - thrown.z) / s).toFixed(1)}; })));
		await look(`crash${n + 1}-${moment}`); }
	for (let i = 0; i < 150 && await p.evaluate(() => Boolean(window.gameSystems.controls.thrown)); i++) await step(66);
}
