// The ground of the town of the island (#1194): node tools/scenery/land.mjs   after a change to the floors of an area
//   heights.bin (meters of the scene it came from, x -80 to 70, z -110 to 170, one each meter, centimeters as int16) and the floors of
//   src/resources/reserved/town/*.json, and their files of paving -> land.bin and land.json there. Runs into the heights of the island (tools/map/island) at its edges.
// The ground is drawn in squares of 2.2 m near the camera, coarser farther away, so it stays well below whatever has a floor of its own.
import fs from 'node:fs';
import {createRequire} from 'node:module';

const {PMTiles} = createRequire(import.meta.url)('pmtiles');
const root = new URL('../../', import.meta.url);
const town = new URL('src/resources/reserved/town/', root);
const Lift = 4;
const Given = {x0: -80, z0: -110, columns: 151, rows: 281};
const Out = {x0: -86, z0: -106, columns: 149, rows: 261};
/** Below a floor, below one beside it, and how far around. Meters */
const Under = 0.66, Beside = 0.3, BesideReach = 3.6, Around = 3;

const given = new Int16Array(new Uint8Array(fs.readFileSync(new URL('heights.bin', import.meta.url))).buffer);
/** Below paving (it follows the slope, so less room is needed than under a floor), and how far around that reaches. Meters */
const UnderPaving = 0.2, PavingReach = 3.2;
const areas = fs.readdirSync(town).filter(name => name.endsWith('.json') && name !== 'land.json')
	.map(name => JSON.parse(fs.readFileSync(new URL(name, town), 'utf8')));
const floors = areas.flatMap(area => area.floors);
const pavings = areas.filter(area => area.paved).map(({paved}) => ({...paved, heights: new Int16Array(new Uint8Array(fs.readFileSync(new URL(paved.file, town))).buffer)}));
/** The lowest paving within PavingReach of a place, or Infinity */
const getPaving = (x, z) => pavings.reduce((lowest, {x0, z0, step, columns, rows, heights}) => {
	const reach = Math.ceil(PavingReach / step), i = Math.round((x - x0) / step), j = Math.round((z - z0) / step);
	for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) {
		const h = i + a < 0 || j + b < 0 || i + a >= columns || j + b >= rows || Math.hypot(a, b) > reach ? -32768 : heights[(j + b) * columns + i + a];
		if (h !== -32768) lowest = Math.min(lowest, h / 100);
	}
	return lowest;
}, Infinity);
const getFloor = (x, z) => floors.reduce((found, {x0, x1, z0, z1, y, y1 = y, along}) => (
	x < x0 || x > x1 || z < z0 || z > z1 ? found : Math.max(found, y + (y1 - y) * (along === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0)))
), -Infinity);

const mapmoor = new Function(`${fs.readFileSync(new URL('mapmoor/mapmoor.js', root), 'utf8')};return Mapmoor`)();
const file = fs.readFileSync(new URL('tools/map/island/heights.pmtiles', root));
const archive = new PMTiles({getKey: () => 'heights', getBytes: async (at, length) => ({data: new Uint8Array(file.subarray(at, at + length)).buffer})});
// the same as src/lib/scenery/island.ts
const island = mapmoor.createExtraLand({origin: {x: 60, z: -950, lat: 22.36, lon: 120.44}, box: {x0: -1690, x1: 1380, z0: -2380, z1: 652},
	getHeightTile: async (zoom, x, y) => (await archive.getZxy(zoom, x, y))?.data ?? null});
await island.loadFine();

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const smooth = t => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1));
/** East of the street a river begins, which is not there yet (part 3): the ground goes on as it is at x = 24. North of the plaza it does not */
const north = z => clamp((5 - z) / 10, 0, 1);
const isHeld = z => 24 + 36 * north(z);
const getGiven = (x, z) => given[clamp(z - Given.z0, 0, Given.rows - 1) * Given.columns + clamp(Math.round(clamp(x, -80, isHeld(z))) - Given.x0, 0, Given.columns - 1)] / 100 + Lift;
const getShare = (x, z) => smooth((x + 80) / 30) * (1 - smooth((x - 24 - 16 * north(z)) / (16 + 4 * north(z)))) * smooth((z + 104) / 16) * (1 - smooth((z - 142) / 10));

const land = new Float64Array(Out.columns * Out.rows), covered = new Uint8Array(land.length);
for (let j = 0, at = 0; j < Out.rows; j++) for (let i = 0; i < Out.columns; i++, at++) {
	const [x, z] = [Out.x0 + i, Out.z0 + j], on = island.toMap(x, z), now = island.getLand(on.x, on.z) ?? 0, floor = getFloor(x, z);
	land[at] = now + (getGiven(x, z) - now) * getShare(x, z);
	if (floor > -Infinity) { land[at] = floor - Under; covered[at] = 1; continue; }
	for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) {
		const beside = Math.hypot(a, b) < BesideReach ? getFloor(x + a, z + b) : -Infinity;
		if (beside > -Infinity) land[at] = Math.min(land[at], beside - Beside);
	}
	land[at] = Math.min(land[at], getPaving(x, z) - UnderPaving);
}
const out = Int16Array.from(land, (height, at) => {
	if (covered[at]) for (let b = -Around; b <= Around; b++) for (let a = -Around; a <= Around; a++) {
		const i = at % Out.columns + a, j = Math.floor(at / Out.columns) + b;
		if (i >= 0 && j >= 0 && i < Out.columns && j < Out.rows) height = Math.min(height, land[j * Out.columns + i]);
	}
	return Math.round(height * 100);
});
fs.writeFileSync(new URL('land.bin', town), Buffer.from(out.buffer));
fs.writeFileSync(new URL('land.json', town), JSON.stringify({note: '街區的地面：每 step 公尺一格的高度（公分，int16）。x 東、z 南；由北到南一列一列，每列由西到東。tools/scenery/land.mjs 產生',
	file: 'land.bin', x0: Out.x0, z0: Out.z0, step: 1, columns: Out.columns, rows: Out.rows}, null, '\t') + '\n');
console.log(`land.bin: ${Out.columns} x ${Out.rows}, ${floors.length} floors and ${pavings.length} paved areas, ${Math.min(...out) / 100} to ${Math.max(...out) / 100} m`);
