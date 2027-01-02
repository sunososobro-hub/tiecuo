// Loses the vehicle and finds it again (#1401). Crashes it at speed at the road side, and calls it, CRASHES times each.
//   REAL=1 WALK=link NODRAW=1 GPU=webgl QUERY='mode=relax&ride=moto&nostats=1' PROBE=tools/systems-probe.js PLAY=tools/own-ride.play.js node tools/preview.mjs <folder> run=24.84278,121.33326,5,330,0
// RIDE=moto|scooter which one. BEFORE=1: an older build without calling, only the crashes are told.
// Each crash: aimed from the road 20 to 60 degrees off its course, at one side or the other, until the rider is thrown. Told: where the
// vehicle came to lie, metres off the road, from the rider once standing, whether one can walk there (a path of half metres around walls and steep land) and whether it can be got on
const E = process.env, times = +(E.CRASHES || 20), {writeFileSync} = await import('node:fs');
const kind = E.RIDE || 'moto';
await p.waitForFunction(() => window.gameSystems?.ride && window.gameSystems.controls?.walkState === 'walking' && window.gameSystems.street.nearLanes.length, null, {timeout: 900000});
await p.waitForTimeout(10000);
const crashes = [];
await p.evaluate(() => {
	const {ride, controls, street, terrain} = window.gameSystems, {collision} = controls;
	const height = (x, z) => terrain.terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);
	const offRoad = (x, z, scale) => { let least = 1e9; for (const {road: {points, half}} of street.nearLanes) for (let i = 1; i < points.length; i++) { const [a, b] = [points[i - 1], points[i]], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); least = Math.min(least, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) - half); } return Math.max(0, least / scale); };
	// from one place to within `near` metres of the other on foot: half a metre at a time, clear of walls, water and slopes over 45 degrees
	const canWalk = (from, to, scale, near) => {
		const cell = 0.5 * scale, seen = new Set(['0,0']), open = [[0, 0]], spot = ([i, j]) => ({x: from.x + i * cell, z: from.z + j * cell});
		while (open.length && seen.size < 30000) {
			const at = open.shift(), here = spot(at), h = height(here.x, here.z);
			if (Math.hypot(here.x - to.x, here.z - to.z) < near * scale) return true;
			for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
				const next = [at[0] + di, at[1] + dj], key = next.join();
				if (seen.has(key)) continue;
				seen.add(key);
				const q = spot(next), g = height(q.x, q.z), pushed = collision.pushOnFoot(here, q.x, q.z, g, 0.3 * scale);
				if (g === null || Math.hypot(pushed.x - q.x, pushed.z - q.z) > 0.02 * scale || Math.abs(g - h) > cell || Math.hypot(next[0], next[1]) > 120) continue;
				open.push(next);
			}
		}
		return false;
	};
	window.ownRide = {offRoad, canWalk, height};
});
for (let n = 0; n < times; n++) {
	// put on the road, a new place each time, and off at an angle
	const begun = await p.evaluate(async ([n, kind]) => {
		const {ride, controls, street} = window.gameSystems, nav = controls.freeNavigator, scale = ride.scale > 1 ? ride.scale : 1.1;
		const me = controls.personPosition, roads = street.nearLanes.map(lane => lane.road).filter(road => !road.isBridge && road.half / scale > 2);
		let best = null;
		for (const {points, half} of roads) for (let i = 1; i < points.length; i++) { const away = Math.hypot(points[i][0] - me.x, points[i][1] - me.z); if (away > 12 * scale && away < 120 * scale && (!best || Math.abs(away - 30 * scale) < Math.abs(best.away - 30 * scale))) best = {a: points[i - 1], b: points[i], half, away}; }
		if (!best) return 'no road';
		const course = Math.atan2(best.b[0] - best.a[0], best.b[1] - best.a[1]) + (n % 4 < 2 ? 0 : Math.PI), off = (20 + 40 * ((n * 7) % 10) / 9) * Math.PI / 180 * (n % 2 ? 1 : -1);
		if (ride.current) ride.getOut();
		const one = ride.leave(kind, {x: best.b[0], z: best.b[1], heading: course + off});
		ride.getIn(one);
		one.pose.speed = 16;
		window.one = one;
		const pads = {throttle: 1, steer: 0, handbrake: false};
		Object.defineProperty(nav, 'pads', {configurable: true, get: () => pads, set: () => {}});
		return 'go';
	}, [n, kind]);
	if (begun !== 'go') { console.log(n, begun); continue; }
	const thrown = await p.waitForFunction(() => window.gameSystems.controls.thrown || !window.gameSystems.controls.ride, null, {timeout: 90000}).then(() => true).catch(() => false);
	if (!thrown) { console.log(n, 'nothing in the way'); await p.evaluate(() => { const c = window.gameSystems.controls; window.one.pose.speed = 0; window.gameSystems.ride.getOut(); }); crashes.push(null); continue; }
	await p.waitForFunction(() => !window.gameSystems.controls.thrown && window.one.tip && window.one.tip.vx === 0 && window.one.tip.vz === 0, null, {timeout: 180000}).catch(() => console.log(n, 'did not come to rest'));
	await p.waitForTimeout(1500);
	const end = await p.evaluate(() => {
		const {ride, controls} = window.gameSystems, me = controls.personPosition, {x, z} = window.one.pose, scale = 1.102;
		const pill = document.querySelector('[data-find]');
		const walk = window.ownRide.canWalk(me, {x, z}, scale, 1.6);
		const found = {away: +(Math.hypot(me.x - x, me.z - z) / scale).toFixed(1), off: +window.ownRide.offRoad(x, z, scale).toFixed(1), meOff: +window.ownRide.offRoad(me.x, me.z, scale).toFixed(1), walk, told: pill && !pill.hidden ? pill.textContent : ''};
		return found;
	});
	// walked up to and got on
	end.up = await p.evaluate(() => {
		const {ride} = window.gameSystems;
		const near = [...ride.getAround(window.one.pose.x, window.one.pose.z, 1.1)].some(({pose}) => pose === window.one.pose);
		if (near) ride.getIn(window.one);
		return near && !window.one.tip && ride.driven === window.one;
	});
	crashes.push(end);
	console.log('crash', n + 1, JSON.stringify(end));
	if (n < 2) await p.evaluate(() => { window.gameSystems.ride.getOut(); });
}
const real = crashes.filter(Boolean);
console.log(`crashes ${real.length}: within 30 m ${real.filter(c => c.away <= 30).length}, walked to ${real.filter(c => c.walk).length}, got on ${real.filter(c => c.up).length}, farthest from the road ${Math.max(...real.map(c => c.off))} m, from the rider ${Math.max(...real.map(c => c.away))} m`);
const calls = [];
if (!E.BEFORE) for (let n = 0; n < times; n++) {
	const told = await p.evaluate(async n => {
		const {ride, controls, street} = window.gameSystems, scale = 1.102;
		if (ride.current) ride.getOut();
		// up to 60 m off in another direction each time, on foot
		const at = ride.mine.pose, turn = n * 2.4, far = (15 + n * 2.2) * scale, h = window.ownRide.height(at.x + Math.cos(turn) * far, at.z + Math.sin(turn) * far);
		if (h !== null) controls.teleport(at.x + Math.cos(turn) * far, at.z + Math.sin(turn) * far);
		return h !== null;
	}, n);
	await p.waitForFunction(() => window.gameSystems.controls.walkState === 'walking', null, {timeout: 120000});
	await p.waitForTimeout(5000);
	const before = await p.evaluate(() => { window.pose = window.gameSystems.ride.mine.pose; return window.gameSystems.ride.mine.vehicle.type; });
	await p.keyboard.press('KeyB');
	await p.waitForTimeout(1500);
	const end = await p.evaluate(before => {
		const {ride, controls, street} = window.gameSystems, me = controls.personPosition, {x, z, heading} = ride.mine.pose, scale = 1.102;
		const others = [...ride.getTraffic(x, z, scale)].filter(({pose, spec}) => Math.hypot(pose.x - x, pose.z - z) < 1.2 * scale).length;
		return {came: ride.mine.pose !== window.pose, type: ride.mine.vehicle.type, on: street.isOnRoad(x, z), away: +(Math.hypot(me.x - x, me.z - z) / scale).toFixed(1), others, tip: !!ride.mine.tip, said: document.querySelector('[data-find]')?.textContent};
	}, before);
	calls.push(end);
	console.log('call', n + 1, JSON.stringify(end));
}
if (calls.length) console.log(`calls ${calls.length}: came ${calls.filter(c => c.came).length}, on the road ${calls.filter(c => c.on).length}, in another one ${calls.filter(c => c.others).length}, farthest ${Math.max(...calls.map(c => c.away))} m`);
writeFileSync(out + '/own-ride.json', JSON.stringify({crashes, calls}));
