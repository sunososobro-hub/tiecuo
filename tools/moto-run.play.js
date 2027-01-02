// Rides the motorcycle down a road by itself (#1335) and tells how each bend went: speed into it, furthest lean, whether a wheel left the road.
//   REAL=1 WALK=link NODRAW=1 GPU=webgl QUERY='debug&day=1&ride=moto&nostats=1' PROBE=tools/systems-probe.js PLAY=tools/moto-run.play.js node tools/preview.mjs <folder> run=24.84278,121.33326,5,330,0
// MOTO_KEYS=1 has only whole keys (W S A D), as a keyboard, MOTO_EVERY=0.1 seconds between two decisions. MOTO_ROUTE=<file>: [[lat, lon], ...] along the road, MOTO_BENDS='lat,lon ...' the bends told of; both are 台 7 乙 when left out.
// MOTO_SHOTS='lat,lon ...' stops there, and at the start, for a picture through the rider's eyes and one from behind. MOTO_HOLD=m/s² to the side the rider dares (7). MOTO_RACE=1 does not brake.
// MOTO_CARRY=33 carries it down the road at that many m/s of the real clock, whatever the frames take: is the map there in time? Told: how far ahead of it the tiles had their roads
const E = process.env, {readFileSync, writeFileSync} = await import('node:fs');
const route = JSON.parse(readFileSync(E.MOTO_ROUTE || 'tools/moto-route.json', 'utf8')), places = text => text.trim().split(/\s+/).filter(Boolean).map(p => p.split(',').map(Number));
const bends = places(E.MOTO_BENDS ?? '24.84887,121.33440 24.84913,121.33516 24.85152,121.33937 24.85101,121.34032 24.85118,121.34332 24.85110,121.34462 24.85392,121.34367 24.85305,121.34464 24.85151,121.34632 24.84995,121.35121 24.85240,121.35371 24.85386,121.35698');
const stops = places(E.MOTO_SHOTS ?? '');
// MOTO_LEVEL=easy|standard|hard: how much help in the bends (#1408), hard when left out: the rider of this script needs none
// MOTO_TYPE=scooter|car puts one at the start instead, also in an older build without &ride=moto
if (E.MOTO_TYPE) {
	await p.waitForFunction(() => window.gameSystems?.ride && window.gameSystems.controls?.walkState === 'walking' && window.gameSystems.street.nearLanes.length, null, {timeout: 600000});
	await p.evaluate(([type, [a, b]]) => {
		const {ride} = window.gameSystems, R = 20037508.342789244, [p, q] = [a, b].map(([lat, lon]) => [Math.log(Math.tan((90 + lat) * Math.PI / 360)) / Math.PI * R, lon / 180 * R]);
		ride.leave(type, {x: p[0], z: p[1], heading: Math.atan2(q[0] - p[0], q[1] - p[1])}); ride.getIn(ride.owned.at(-1));
	}, [E.MOTO_TYPE, [route[0], route[3]]]);
}
await p.waitForFunction(() => window.gameSystems?.ride?.driven, null, {timeout: 600000});
await p.waitForFunction(() => window.gameSystems.ride.driven.vehicle.type !== 'moto' || !('guideKit' in window.gameSystems.ride) || window.gameSystems.ride.guide, null, {timeout: 60000});
await p.evaluate(({route, stops, keys, every, hold, race, carry, level}) => {
	const {ride, controls, street, terrain} = window.gameSystems, nav = controls.freeNavigator, {state, spec, scale} = nav.ride, R = 20037508.342789244;
	const toMap = ([lat, lon]) => ({x: Math.log(Math.tan((90 + lat) * Math.PI / 360)) / Math.PI * R, z: lon / 180 * R});
	// metres from the start, a point every 2 m, 1.1 m to the right of the middle
	const raw = route.map(toMap), zero = raw[0], flat = raw.map(({x, z}) => [(x - zero.x) / scale, (z - zero.z) / scale]), mid = [];
	for (let i = 1, left = 0; i < flat.length; i++) {
		const [a, b] = [flat[i - 1], flat[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
		for (; left < d; left += 2) mid.push([a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d]);
		left -= d;
	}
	const soft = mid.map((_, i) => { let x = 0, z = 0, n = 0; for (let k = -3; k <= 3; k++) { const q = mid[Math.max(0, Math.min(mid.length - 1, i + k))]; x += q[0]; z += q[1]; n++; } return [x / n, z / n]; });
	const way = i => { const [a, b] = [soft[Math.max(0, i - 1)], soft[Math.min(soft.length - 1, i + 1)]]; return Math.atan2(b[0] - a[0], b[1] - a[1]); }, turn = a => Math.atan2(Math.sin(a), Math.cos(a));
	const line = soft.map(([x, z], i) => { const h = way(i); return [x - Math.cos(h) * 1.1, z + Math.sin(h) * 1.1]; });
	const bend = soft.map((_, i) => turn(way(Math.min(soft.length - 1, i + 3)) - way(Math.max(0, i - 3))) / 12);
	const fast = bend.map(k => race ? spec.maxSpeed : Math.min(spec.maxSpeed, Math.sqrt(hold / Math.max(1e-4, Math.abs(k)))));
	for (let i = fast.length - 2; i >= 0; i--) fast[i] = Math.min(fast[i], Math.sqrt(fast[i + 1] ** 2 + 2 * 5.5 * 2));
	const where = point => { const q = toMap(point), x = (q.x - zero.x) / scale, z = (q.z - zero.z) / scale; let best = 0; soft.forEach((s, i) => { if (Math.hypot(s[0] - x, s[1] - z) < Math.hypot(soft[best][0] - x, soft[best][1] - z)) best = i; }); return best; };
	if (ride.guide) Object.defineProperty(ride.guide, 'level', {configurable: true, get: () => level, set: () => {}});
	const own = Object.getPrototypeOf(nav).updateRide, log = [], waits = stops.map(where), pads = {throttle: 0, steer: 0, handbrake: false};
	let at = 0, time = 0, stuck = 0, next = 0, clock = 0;
	const moto = window.moto = {log, line: soft, bend, done: null, paused: false, at: () => at, where, count: 0};
	// metres of the road ahead whose tiles are there, up to 600
	const {tiles} = window.gameSystems, size = 2 * R / 2 ** 16, seen = () => {
		const there = new Set([...tiles.tiles.values()].filter(tile => tile.roads).map(({position: {x, z}}) => Math.round(x / size) + ',' + Math.round(z / size)));
		let far = 0;
		while (far < 600 && at + far / 2 < soft.length && there.has(Math.floor((soft[at + far / 2][0] * scale + zero.x) / size) + ',' + Math.floor((soft[at + far / 2][1] * scale + zero.z) / size))) far += 20;
		return at + far / 2 >= soft.length ? 600 : far;
	};
	const wheel = (x, z) => street.isOnRoad(x, z);
	Object.defineProperty(nav, 'pads', {configurable: true, get: () => pads, set: () => {}});
	nav.updateRide = function (seconds) {
		if (!this.ride || this.ride.state !== state) { moto.done = moto.done ?? 'off the saddle'; return own.call(this, seconds); }
		if (moto.paused || moto.done) { Object.assign(pads, {throttle: moto.done ? -1 : 0, steer: 0}); return own.call(this, moto.done ? seconds : 1e-5); }
		if (carry) {
			// nothing stops it: this is about the map
			this.getDepth = () => 0;
			const now = performance.now(); clock = clock || now;
			at = Math.min(line.length - 5, Math.round((now - clock) / 1000 * carry / 2));
			Object.assign(state, {x: line[at][0] * scale + zero.x, z: line[at][1] * scale + zero.z, heading: way(at), speed: carry, slide: 0, lean: 0});
			Object.assign(pads, {throttle: 1, steer: 0}); own.call(this, 1e-5);
			log.push([(now - clock) / 1000, at, carry, 0, 0, wheel(state.x, state.z) ? 1 : 0, 0, terrain.terrainHeightProvider.getHeightGlobalInterpolated(state.x, state.z, true) === null ? null : 1, 4, 0, 0, 0, state.x, state.z, 0, seen()]);
			if (at >= line.length - 5) moto.done = 'end of the road';
			return;
		}
		// what was left behind on the road is taken away: this is about the road
		for (const lane of street.nearTraffic) lane.vehicles = [];
		for (let left = Math.min(seconds, 0.1); left > 1e-6 && this.ride; left -= 1 / 60) {
			const step = Math.min(left, 1 / 60), x = (state.x - zero.x) / scale, z = (state.z - zero.z) / scale, v = Math.max(0, state.speed);
			while (at < line.length - 1 && Math.hypot(line[at + 1][0] - x, line[at + 1][1] - z) <= Math.hypot(line[at][0] - x, line[at][1] - z)) at++;
			const far = Math.max(5, Math.min(30, v * 0.75)), astray = Math.hypot(line[at][0] - x, line[at][1] - z), to = line[Math.min(line.length - 1, at + Math.round(far / 2))], dx = to[0] - x, dz = to[1] - z;
			const ask = -2 * Math.sin(turn(Math.atan2(dx, dz) - state.heading)) / Math.max(4, Math.hypot(dx, dz)) * v * v, most = Math.min(v * v / spec.turnRadius, 9.81 * Math.tan(spec.feel.tilt ?? 0.65));
			const steer = v < 0.5 ? 0 : Math.max(-1, Math.min(1, ask / most)), want = fast[Math.min(fast.length - 1, at + 1)] * (astray > 1.8 ? Math.max(0.35, 1.8 / astray) : 1), more = want - v;
			if (time >= next) {
				next += every || 1 / 60;
				pads.throttle = keys ? (more > 0.6 ? 1 : more < -0.8 ? -1 : 0) : more > 0 ? Math.min(1, more / 2) : Math.max(-1, more / 2.5);
				pads.steer = keys ? (Math.abs(steer - state.steer) < 0.08 && Math.abs(steer) < 0.15 ? 0 : steer > 0 && steer > state.steer ? 1 : steer < 0 && steer < state.steer ? -1 : 0) : steer;
			}
			const before = state.heading;
			own.call(this, step);
			time += step;
			const ground = terrain.terrainHeightProvider.getHeightGlobalInterpolated(state.x, state.z, true), sin = Math.sin(state.heading), cos = Math.cos(state.heading);
			const ahead = [50, 100, 200, 300].filter(m => terrain.terrainHeightProvider.getHeightGlobalInterpolated(state.x + sin * m * scale, state.z + cos * m * scale, true) !== null).length;
			log.push([time, at, state.speed, state.lean, state.slide ?? 0, wheel(state.x, state.z) ? 1 : 0, state.hit ? state.hit.speed : 0, ground === null ? null : (this.camera.position.y - ground) / scale, ahead, (state.heading - before) / step, pads.steer, state.pitch ?? 0, state.x, state.z, Math.hypot(line[at][0] - x, line[at][1] - z)].map(n => n === null ? null : +n.toFixed(3)));
			stuck = v < 0.3 && time > 4 ? stuck + step : 0;
			if (waits.length && at >= waits[0]) { waits.shift(); moto.paused = true; break; }
			if (at >= line.length - 4) { moto.done = 'end of the road'; break; }
			if (stuck > 6) { moto.done = 'stuck'; break; }
			if (time > 900) { moto.done = 'out of time'; break; }
		}
	};
}, {route, stops, keys: !!E.MOTO_KEYS, every: +(E.MOTO_EVERY || 0), hold: +(E.MOTO_HOLD || 7), race: !!E.MOTO_RACE, carry: +(E.MOTO_CARRY || 0), level: E.MOTO_LEVEL || 'hard'});
// with NODRAW it draws for the pictures only
const eyes = async isOwn => { await p.evaluate(isOwn => { window.drawNow = true; const nav = window.gameSystems.controls.freeNavigator; if (nav.isThirdPerson === isOwn) nav.toggleThirdPerson(); }, isOwn); await p.waitForTimeout(+(E.MOTO_SETTLE || 20000)); }, go = () => p.evaluate(() => { window.drawNow = false; moto.paused = false; });
if (stops.length) { await p.evaluate(() => { moto.paused = true; }); await eyes(true); await shot('moto-start-eyes'); await eyes(false); await shot('moto-start-behind'); await go(); }
for (let n = 0, was = -1; ; ) {
	const now = await p.evaluate(() => ({at: moto.at(), done: moto.done ?? (window.gameSystems.controls.freeNavigator.ride ? null : 'thrown off'), paused: moto.paused, n: moto.log.length, last: moto.log.at(-1)}));
	if (now.paused) {
		n++; await eyes(true); await shot(`moto-bend${n}-eyes`); await eyes(false); await shot(`moto-bend${n}-behind`);
		await go(); continue;
	}
	if (Math.floor(now.at / 250) !== was) { was = Math.floor(now.at / 250); console.log('at', now.at * 2, 'm', JSON.stringify(now.last)); }
	if (now.done) { console.log('ended:', now.done, 'at', now.at * 2, 'm'); break; }
	await p.waitForTimeout(1000);
}
const {log, marks, tightest} = await p.evaluate(bends => ({log: moto.log, marks: bends.map(moto.where), tightest: moto.bend}), bends);
writeFileSync(out + '/moto-run.json', JSON.stringify(log));
console.log('bend\tradius m\tinto it km/h\tslowest km/h\tlean °\toff the road s\thit m/s');
marks.forEach((mark, i) => {
	const rows = log.filter(r => r[1] >= mark - 20 && r[1] <= mark + 20), entry = rows[0];
	if (!entry) { console.log(i + 1, 'not reached'); return; }
	const most = (f, g = Math.max) => rows.reduce((a, r) => g(a, f(r)), g === Math.max ? -1 / 0 : 1 / 0), tight = Math.max(...tightest.slice(Math.max(0, mark - 12), mark + 12).map(Math.abs));
	console.log([i + 1, (1 / tight).toFixed(0), (entry[2] * 3.6).toFixed(0), (most(r => r[2], Math.min) * 3.6).toFixed(0), (most(r => Math.abs(r[3])) * 180 / Math.PI).toFixed(0), (rows.filter(r => !r[5]).length / 60).toFixed(1), most(r => r[6]).toFixed(1)].join('\t'));
});
if (E.MOTO_CARRY) { const least = log.map(r => r[15]); console.log('carried at', E.MOTO_CARRY, 'm/s:', log.length, 'frames in', log.at(-1)[0].toFixed(0), 's, road there ahead: least', Math.min(...least), 'm, under 200 m in', least.filter(m => m < 200).length, 'frames'); }
const seconds = log.at(-1)[0], most = f => log.reduce((a, r) => Math.max(a, f(r)), -1 / 0);
console.log('all:', (log.at(-1)[1] * 2 / 1000).toFixed(2), 'km', seconds.toFixed(0), 's, top', (most(r => r[2]) * 3.6).toFixed(0), 'km/h, off the road', (log.filter(r => !r[5]).length / 60).toFixed(1), 's, hits over 1 m/s', log.filter(r => r[6] > 1).length, ', no ground under it', log.filter(r => r[7] === null).length, ', ground seen less than 300 m ahead', log.filter(r => r[8] < 4).length, 'of', log.length, 'steps, eyes above the ground m', Math.min(...log.map(r => r[7] ?? 99)).toFixed(2), most(r => r[7] ?? -99).toFixed(2));
