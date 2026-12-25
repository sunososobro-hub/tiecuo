// Walks 300 houses on a grid from the front door and checks that every room can be reached. Run: node tools/interior.test.mjs
import {readFileSync} from 'node:fs';
const source = readFileSync(new URL('../src/street/interior.js', import.meta.url));
const {planInterior, floorAt} = await import('data:text/javascript;base64,' + source.toString('base64'));
const BODY = .24, STEP = .5, GRID = .12;
let rooms = 0, unreachable = 0;
for (let seed = 1; seed <= 300; seed++) {
	const plan = planInterior(['w', 'tb', 'btw', 'wtwb'][seed % 4].split(''), seed, seed % 5 ? undefined : '派出所');
	const blocked = (x, z, y) => plan.solids.some(w => x > w.x0 - BODY && x < w.x1 + BODY && z > w.z0 - BODY && z < w.z1 + BODY && y + 1.6 > w.y0 && y + .3 < w.y1);
	const queue = [[0, -2.5, .15]], seen = new Set(), reached = [];
	while (queue.length) {
		const [x, z, y] = queue.pop();
		for (const [dx, dz] of [[GRID, 0], [-GRID, 0], [0, GRID], [0, -GRID]]) {
			const nx = x + dx, nz = z + dz;
			if (nz > -2 || nz < -12 || Math.abs(nx) > 2.25 || blocked(nx, nz, y)) continue;
			const ny = floorAt(plan, nx, nz, y, STEP), key = `${Math.round(nx / GRID)},${Math.round(nz / GRID)},${Math.round(ny * 3)}`;
			if (seen.has(key)) continue;
			seen.add(key); queue.push([nx, nz, ny]); reached.push([nx, nz, ny]);
		}
	}
	for (const room of plan.rooms) {
		rooms++;
		if (!reached.some(([, z, y]) => z > room.z0 && z < room.z1 && Math.abs(y - room.y) < .05)) unreachable++;
	}
}
console.log({rooms, unreachable});
process.exit(unreachable ? 1 : 0);
