// An ordinary person rides the motorcycle down a road, again and again (#1408): whole keys only, 0.3 s late, W held wherever the road is straight.
//   REAL=1 WALK=link NODRAW=1 GPU=webgl QUERY='debug&day=1&ride=moto&nostats=1' PROBE=tools/systems-probe.js PLAY=tools/moto-people.play.js node tools/preview.mjs <folder> run=24.84278,121.33326,5,330,0
// That is 台 7 乙. 北宜公路: run=24.85907,121.79025,5,330,0 and MOTO_ROUTE=tools/moto-route-beiyi.json.
// MOTO_LEVELS='easy standard hard' how much help, MOTO_RUNS=10 rides each, MOTO_LATE=0.3 s. MOTO_HANDS=1: nobody steers at all. MOTO_FAST=4 times as fast as the clock, MOTO_STEP=1 the most seconds of riding between two frames of the map
// Told for each level: time, crashes (thrown off), seconds beside the road; for each bend: radius, speed into it, seconds beside the road, rides that ended there
// The camera: how far it was beside the road while the wheels were on it. An older build without the help: MOTO_LEVELS=hard
// How they ride: they see the road as it was 0.3 s ago, press for as long as they think the bend needs (up to 20 % wrong, other at every bend), look again
// after a third of a second. With a sign they let go of W below its number and brake above it; without one they brake when the bend is near and they are fast.
const E = process.env, {readFileSync, writeFileSync} = await import('node:fs');
const route = JSON.parse(readFileSync(E.MOTO_ROUTE || 'tools/moto-route.json', 'utf8'));
await p.waitForFunction(() => window.gameSystems?.ride?.driven && window.gameSystems.street.nearLanes.length, null, {timeout: 600000});
// it comes a moment after one is in the saddle; an older build has none
await p.waitForFunction(() => !('guideKit' in window.gameSystems.ride) || window.gameSystems.ride.guide, null, {timeout: 60000});
// the game keeps its `bends` to itself: the same file once more
await p.evaluate(code => { window.bends = new Function(code + '; return {traceRoad, findOnRoad, getNextBend};')(); }, readFileSync('partmoor/bends/bends.js', 'utf8').replace(/^export /gm, ''));
await p.evaluate(({route, levels, runs, late, hands, most, fast}) => {
	const {ride, controls, street, tiles} = window.gameSystems, nav = controls.freeNavigator, owned = ride.driven, {pose: state} = owned, scale = nav.ride.scale, R = 20037508.342789244;
	const points = route.map(([lat, lon]) => [Math.log(Math.tan((90 + lat) * Math.PI / 360)) / Math.PI * R, lon / 180 * R]), first = Math.atan2(points[2][0] - points[0][0], points[2][1] - points[0][1]);
	const line = bends.traceRoad([{points, half: 3 * scale, oneway: false}], ...points[0], first, {scale, reach: 1e6, behind: 0}), long = (line.points.length - 1) * line.every;
	const size = 2 * R / 2 ** 16, pads = {throttle: 0, steer: 0, handbrake: false}, place = at => { const i = Math.min(line.points.length - 1, Math.round(at / line.every)); return {x: line.x + line.points[i][0] * scale, z: line.z + line.points[i][1] * scale, heading: line.ways[i]}; };
	// the roads of the tiles are there for the next 300 m
	const isThere = at => { const have = new Set([...tiles.tiles.values()].filter(tile => tile.roads).map(({position: {x, z}}) => Math.round(x / size) + ',' + Math.round(z / size))); for (let m = at; m <= Math.min(long, at + 300); m += 20) { const {x, z} = place(m); if (!have.has(Math.floor(x / size) + ',' + Math.floor(z / size))) return false; } return street.nearLanes.length > 0; };
	const people = window.people = {rides: [], done: false, line, long, now: () => [levels[0], people.rides.length, Math.round(at)]}, own = Object.getPrototypeOf(nav).updateRide, todo = levels.flatMap(level => Array.from({length: runs}, (_, i) => [level, i + 1]));
	let at = 0, one = null, settle = 0;
	Object.defineProperty(nav, 'pads', {configurable: true, get: () => pads, set: () => {}});
	// metres the camera is beside the road: in the bushes
	const beside = ({x, z}) => { const here = bends.findOnRoad({...line, points: line.points.slice(Math.max(0, Math.floor(at / line.every) - 12), Math.floor(at / line.every) + 12), halves: line.halves}, x, z, 0), wide = Math.max(...street.nearLanes.filter(({road}) => street.isOnRoad(x, z) || road.points.some(([a, b]) => Math.hypot(a - x, b - z) < 20 * scale)).map(({road}) => road.half / scale), 0) || 3; return street.isOnRoad(x, z) ? 0 : Math.max(0, Math.abs(here.aside) - wide); };
	const begin = () => {
		const [level, seed] = todo.shift(), {x, z, heading} = place(0); let chance = seed * 7919 + 13;
		at = 0; settle = 0;
		one = {level, seed, log: [], time: 0, seen: [], next: 0, tap: {way: 0, until: 0}, part: -1, eye: 1, wait: true, chance: () => (chance = chance * 16807 % 2147483647) / 2147483647};
		if (nav.thrown) nav.standUp();
		// 1.1 m to the right of the middle
		Object.assign(state, {x: x - Math.cos(heading) * 1.1 * scale, z: z + Math.sin(heading) * 1.1 * scale, heading, speed: 0, slide: 0, lean: 0, leanRate: 0, steer: 0, spin: 0, push: 0});
		ride.getIn(owned); if (ride.guide) Object.defineProperty(ride.guide, 'level', {configurable: true, get: () => level, set: () => {}});
	};
	const end = how => { const {level, seed, log, time} = one; people.rides.push({level, seed, how, time, at: Math.round(at), log}); if (todo.length) begin(); else { one = null; people.done = true; } };
	const ask = now => {
		const {speed, lean} = state, on = bends.findOnRoad({...line, points: line.points.slice(Math.max(0, Math.floor(at / line.every) - 10), Math.floor(at / line.every) + 40)}, state.x, state.z, state.heading), from = Math.max(0, Math.floor(at / line.every) - 10) * line.every;
		at = from + on.at;
		const i = Math.floor(at / line.every), bend = line.curves[Math.min(line.curves.length - 1, Math.floor((at + speed * 0.7) / line.every))], ahead = line.curves.slice(i, Math.floor((at + speed * 1.2) / line.every) + 1).reduce((a, k) => Math.max(a, Math.abs(k)), 0), sign = ride.guide?.sign;
		if (Math.floor(at / 60) !== one.part) { one.part = Math.floor(at / 60); one.eye = 0.8 + one.chance() * 0.4; }
		one.seen.push({now, speed, bend, ahead, lean, aside: on.aside, askew: on.askew, eye: one.eye, most: sign ? sign.speed / 3.6 : null});
		while (one.seen.length > 1 && one.seen[1].now <= now - late) one.seen.shift();
		const s = one.seen[0];
		if (now >= one.next) {
			const need = Math.max(-1, Math.min(1, (s.bend * s.speed ** 2 * s.eye + 0.81 * (1.1 - s.aside) - 1.44 * s.speed * Math.sin(s.askew)) / 9.81 + (one.chance() - 0.5) * 0.04)), beat = 0.35 * (0.85 + one.chance() * 0.3), share = Math.abs(need);
			one.next = now + beat; one.tap = {way: share < 0.06 ? 0 : Math.sign(need), until: now + (share > 0.85 ? beat : beat * share)};
			// with the slowing down done for them they just hold W
			pads.throttle = one.level === 'easy' ? 1 : s.most !== null ? (s.speed > s.most ? -1 : s.speed > s.most - 1.5 ? 0 : 1) : s.ahead > 0.022 ? (s.speed > 17 ? -1 : 0) : 1;
		}
		pads.steer = !hands && now < one.tap.until ? one.tap.way : 0;
		return on;
	};
	nav.updateRide = function (seconds) {
		if (!one) return own.call(this, 1e-5);
		if (one.wait) { Object.assign(pads, {throttle: 0, steer: 0}); own.call(this, 1e-5); settle = isThere(0) ? settle + 1 : 0; if (settle > 5) one.wait = false; return; }
		for (const lane of street.nearTraffic) lane.vehicles = [];
		for (let left = Math.min(seconds * fast, most); left > 1e-6 && this.ride; left -= 1 / 60) {
			const step = Math.min(left, 1 / 60); ask(one.time); own.call(this, step); one.time += step;
			const isOn = street.isOnRoad(state.x, state.z); one.log.push([one.time, at, state.speed, isOn ? 0 : 1, state.hit?.speed ?? 0, state.lean, isOn && left <= 1 / 60 ? beside(nav.camera.position) : 0].map(n => +n.toFixed(3)));
			if (!this.ride) return end('thrown off');
			if (at >= long - 12) return end('through');
			if (one.time > 900) return end('out of time');
			if (one.time > 20 && one.log.at(-900)?.[1] > at - 3) return end('stuck');
		}
	};
	begin();
}, {route, levels: (E.MOTO_LEVELS || 'easy standard hard').split(' '), runs: +(E.MOTO_RUNS || 10), late: +(E.MOTO_LATE || 0.3), hands: !!E.MOTO_HANDS, most: +(E.MOTO_STEP || 1), fast: +(E.MOTO_FAST || 4)});
for (let was = -1; ; await p.waitForTimeout(1000)) { const now = await p.evaluate(() => ({done: people.done, n: people.rides.length, last: people.rides.at(-1) && (({level, seed, how, time, at}) => [level, seed, how, time.toFixed(1) + ' s', at + ' m'].join(' '))(people.rides.at(-1))})); if (now.n !== was && now.last) console.log(now.last); was = now.n; if (now.done) break; }
const {rides, bends} = await p.evaluate(() => { const {line, long} = people, found = []; for (let at = 0; ;) { const b = bends.getNextBend(line, {at, aside: 0, askew: 0, half: 3}, {hold: 6, below: 62 / 3.6, least: 0.35}); if (!b || at > long) break; found.push({from: at + b.distance, to: at + b.distance + b.length, radius: b.radius, turn: b.turn * 180 / Math.PI}); at += b.distance + b.length + 2; } return {rides: people.rides, bends: found}; });
writeFileSync(out + '/moto-people.json', JSON.stringify({bends, rides}));
const most = (all, n) => all.reduce((a, r) => r.log.reduce((b, l) => Math.max(b, l[n]), a), 0), mean = list => list.reduce((a, b) => a + b, 0) / list.length, off = (log, from = -1, to = 1e9) => log.filter(r => r[3] && r[1] >= from && r[1] <= to).length / 60;
for (const level of new Set(rides.map(r => r.level))) {
	const all = rides.filter(r => r.level === level), through = all.filter(r => r.how === 'through'), times = through.map(r => r.time);
	console.log(`${level}: ${all.length} rides, thrown off ${all.filter(r => r.how === 'thrown off').length}, through ${through.length}${times.length ? `, seconds ${Math.min(...times).toFixed(0)} to ${Math.max(...times).toFixed(0)}` : ''}, beside the road ${mean(all.map(r => off(r.log))).toFixed(1)} s a ride, the camera ${most(all, 6).toFixed(1)} m beside it at most, top ${(most(all, 2) * 3.6).toFixed(0)} km/h`);
	console.log('bend\tat m\tradius m\tturn °\tinto it km/h\tbeside s\tended here');
	bends.forEach(({from, to, radius, turn}, i) => { const into = all.map(r => r.log.find(l => l[1] >= from)?.[2]).filter(Boolean).map(v => v * 3.6); console.log([i + 1, from.toFixed(0), radius.toFixed(0), turn.toFixed(0), into.length ? `${Math.min(...into).toFixed(0)} to ${Math.max(...into).toFixed(0)}` : '-', mean(all.map(r => off(r.log, from, to + 20))).toFixed(2), all.filter(r => r.how !== 'through' && r.at >= from && r.at <= to + 30).length].join('\t')); });
}
