// The ground of the town of the island (#1194): node tools/scenery/land.mjs   after a change to the floors of an area
//   heights.bin (meters of the scene it came from, x -80 to 70, z -110 to 170, one each meter, centimeters as int16) and the floors of
//   src/resources/reserved/town/*.json, and their files of paving -> land.bin and land.json there. Runs into the heights of the island (tools/map/island) at its edges.
//   The rivers of an area (`water`) are dug, and what is rooted in the ground (`wood.rooted`) is set down on it: its heights in the area's file of trees are written anew.
// The ground is drawn in squares of 2.2 m near the camera, coarser farther away, so it stays well below whatever has a floor of its own.
import fs from 'node:fs';
import {createRequire} from 'node:module';

const {PMTiles} = createRequire(import.meta.url)('pmtiles');
const root = new URL('../../', import.meta.url);
const town = new URL('src/resources/reserved/town/', root);
const Lift = 4;
const Given = {x0: -80, z0: -110, columns: 151, rows: 281};
const Out = {x0: -86, z0: -106, columns: 191, rows: 277};
/** Below a floor, below one beside it, and how far around. Meters */
const Under = 0.66, Beside = 0.3, BesideReach = 3.6, Around = 3;

const given = new Int16Array(new Uint8Array(fs.readFileSync(new URL('heights.bin', import.meta.url))).buffer);
/** Below paving (it follows the slope, so less room is needed than under a floor), and how far around that reaches. Meters */
const UnderPaving = 0.2, PavingReach = 3.2;
const names = fs.readdirSync(town).filter(name => name.endsWith('.json') && name !== 'land.json');
const areas = names.map(name => JSON.parse(fs.readFileSync(new URL(name, town), 'utf8')));
const floors = areas.filter(area => !area.isExact).flatMap(area => area.floors), exactFloors = areas.filter(area => area.isExact).flatMap(area => area.floors);
const readPaving = ({paved}) => ({...paved, heights: new Int16Array(new Uint8Array(fs.readFileSync(new URL(paved.file, town))).buffer)});
const pavings = areas.filter(area => area.paved && !area.isExact).map(readPaving);
/** Of areas with `isExact` only the corners the ground is drawn with are lowered, no more than is needed: a path may run right above another */
const exactPavings = areas.filter(area => area.paved && area.isExact).map(readPaving);
const waters = areas.filter(area => area.water).map(area => area.water);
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
/** Beyond the seawall the ground is the island's own, which the map's beach and sea were cut from */
const getGiven = (x, z) => given[clamp(z - Given.z0, 0, Given.rows - 1) * Given.columns + clamp(Math.round(clamp(x, -80, 64)) - Given.x0, 0, Given.columns - 1)] / 100 + Lift;
const getShare = (x, z) => smooth((x + 80) / 30) * (1 - smooth((x - 52) / 12)) * smooth((z + 104) / 16) * (1 - smooth((z - 142) / 10));

/** Meters: how deep a river is, and how far beyond its edge its bed goes on, under the walls */
const Deep = 1.4, Beyond = 0.5;

/** Where a river runs nearest to a place: how far its edge is (below 0: in it), its level, and how wide its bank slopes */
function getRiver(x, z) {
	let found = null;
	for (const {line} of waters) for (let i = 1; i < line.length; i++) {
		const [ax, az, aHalf, aLevel, aBank = 0] = line[i - 1], [bx, bz, bHalf, bLevel, bBank = 0] = line[i];
		const along = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1), mix = (a, b) => a + (b - a) * along;
		const edge = Math.hypot(x - mix(ax, bx), z - mix(az, bz)) - mix(aHalf, bHalf);
		// not beyond its first and last point
		if ((along === 0 && i === 1 || along === 1 && i === line.length - 1) && edge + mix(aHalf, bHalf) > 1) continue;
		if (!found || edge < found.edge) found = {edge, level: mix(aLevel, bLevel), bank: mix(aBank, bBank)};
	}
	return found;
}

/** Where a road crosses a river on a bridge the land goes on, under the deck: the cars of the map drive on the ground. Null elsewhere */
const getDam = (x, z) => waters.flatMap(({dams = []}) => dams).reduce((found, {x0, x1, z0, z1, y0, y1}) => (
	x < x0 || x > x1 || z < z0 || z > z1 ? found : y0 + (y1 - y0) * (z - z0) / (z1 - z0)), null);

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

	const river = getRiver(x, z), dam = getDam(x, z);
	// where the map has the sea its ground stays at 0
	if (river && (now > 0.05 || x < 60)) {
		const bed = river.level - Deep;
		if (river.edge < Beyond) land[at] = Math.min(land[at], bed);
		else if (river.edge < Beyond + river.bank) land[at] = Math.min(land[at], bed + (land[at] - bed) * smooth((river.edge - Beyond) / river.bank));
	}
	if (dam !== null) land[at] = dam;
}
const dug = Int16Array.from(land, (height, at) => {
	if (covered[at]) for (let b = -Around; b <= Around; b++) for (let a = -Around; a <= Around; a++) {
		const i = at % Out.columns + a, j = Math.floor(at / Out.columns) + b;
		if (i >= 0 && j >= 0 && i < Out.columns && j < Out.rows) height = Math.min(height, land[j * Out.columns + i]);
	}
	return Math.round(height * 100);
});

// The ground as it is drawn: corners every 256th of a tile of zoom 16, two triangles between four of them. Here in meters of the island
const first = island.toMap(0, 0), scale = island.toMap(1, 0).z - first.z;
const Cell = 40075016.68 / 65536 / 256 / scale, [cornerX, cornerZ] = [-(first.z / scale % Cell), first.x / scale % Cell];
const readDug = (x, z) => {
	const [i, j] = [clamp(Math.floor(x - Out.x0), 0, Out.columns - 2), clamp(Math.floor(z - Out.z0), 0, Out.rows - 2)], [u, v] = [x - Out.x0 - i, z - Out.z0 - j], at = j * Out.columns + i;
	return ((out[at] * (1 - u) + out[at + 1] * u) * (1 - v) + (out[at + Out.columns] * (1 - u) + out[at + Out.columns + 1] * u) * v) / 100;
};
const out = dug;
const corners = new Map();
const getCorner = (i, j) => {
	const key = `${i},${j}`;
	if (!corners.has(key)) corners.set(key, {x: cornerX + i * Cell, z: cornerZ + j * Cell, height: readDug(cornerX + i * Cell, cornerZ + j * Cell)});
	return corners.get(key);
};
/** The corners around a place with their shares, for both ways the square between them may be cut */
function getTriangles(x, z) {
	const [i, j] = [Math.floor((x - cornerX) / Cell), Math.floor((z - cornerZ) / Cell)], [u, v] = [(x - cornerX) / Cell - i, (z - cornerZ) / Cell - j];
	const [a, b, c, d] = [getCorner(i, j), getCorner(i + 1, j), getCorner(i, j + 1), getCorner(i + 1, j + 1)];
	return [u + v < 1 ? [[a, 1 - u - v], [b, u], [c, v]] : [[d, u + v - 1], [b, 1 - v], [c, 1 - u]], u > v ? [[a, 1 - u], [b, u - v], [d, v]] : [[a, 1 - v], [c, v - u], [d, u]]];
}
const getDrawn = (x, z) => getTriangles(x, z).map(corners => corners.reduce((sum, [corner, share]) => sum + corner.height * share, 0));
/** Lowers what sticks out over `most` at a place, and nothing else */
function keepBelow(x, z, most) {
	for (const around of getTriangles(x, z)) {
		const over = around.reduce((sum, [{height}, share]) => sum + Math.max(0, height - most) * share, 0), under = around.reduce((sum, [{height}, share]) => sum + Math.max(0, most - height) * share, 0);
		if (over > under) for (const [corner] of around) if (corner.height > most) corner.height = most + (corner.height - most) * under / over - 0.005;
	}
}
/** Below paving and below water, for the corners of the drawn ground. Meters */
const Clear = 0.14;
for (let round = 0; round < 3; round++) {
	for (const {x0, z0, step, columns, rows, heights} of exactPavings) heights.forEach((h, at) => h !== -32768 && keepBelow(x0 + at % columns * step, z0 + Math.floor(at / columns) * step, h / 100 - Clear));
	for (const {x0, x1, z0, z1, y, y1 = y} of exactFloors) for (let z = z0; z <= z1; z += 0.5) for (let x = x0; x <= x1; x += 0.5) keepBelow(x, z, y + (y1 - y) * (z - z0) / (z1 - z0) - Clear);
	for (let z = Out.z0 + 3; z < Out.z0 + Out.rows - 3; z += 0.5) for (let x = 0; x < Out.x0 + Out.columns - 3; x += 0.5) {
		const river = getRiver(x, z);
		if (river && river.edge < 0.1 && getDam(x, z) === null && getDam(x - 1.4, z) === null && getDam(x + 1.4, z) === null) {
			const now = island.toMap(x, z);
			if ((island.getLand(now.x, now.z) ?? 0) > 0.05) keepBelow(x, z, river.level - Clear);
		}
	}
}
for (const {x, z, height} of corners.values()) {
	const [i, j] = [Math.floor(x - Out.x0), Math.floor(z - Out.z0)], [u, v] = [x - Out.x0 - i, z - Out.z0 - j], most = height * 100 - 1;
	if (readDug(x, z) - height < 0.005 || i < 0 || j < 0 || i > Out.columns - 2 || j > Out.rows - 2) continue;
	const cells = [[0, (1 - u) * (1 - v)], [1, u * (1 - v)], [Out.columns, (1 - u) * v], [Out.columns + 1, u * v]].map(([at, share]) => [j * Out.columns + i + at, share]);
	const over = cells.reduce((sum, [at, share]) => sum + Math.max(0, out[at] - most) * share, 0), under = cells.reduce((sum, [at, share]) => sum + Math.max(0, most - out[at]) * share, 0);
	for (const [at] of cells) if (out[at] > most) out[at] = Math.floor(most + (out[at] - most) * under / over);
}
corners.clear();

// What grows out of the ground stands on it, a little in it
for (const {wood} of areas) {
	if (!wood) continue;
	const numbers = new Int16Array(new Uint8Array(fs.readFileSync(new URL(wood.file, town))).buffer);
	let at = 0;
	for (const [slot, count] of Object.entries(wood.kinds)) for (let i = 0; i < count; i++, at += 6) {
		if (!wood.rooted.includes(slot)) continue;
		const [x, z] = [numbers[at] / 100, numbers[at + 2] / 100], on = island.toMap(x, z);
		const isIn = x > Out.x0 + 3 && z > Out.z0 + 3 && x < Out.x0 + Out.columns - 4 && z < Out.z0 + Out.rows - 4;
		numbers[at + 1] = Math.round(((isIn ? Math.min(...getDrawn(x, z)) : island.getLand(on.x, on.z) ?? 0) - 0.12) * 100);
	}
	fs.writeFileSync(new URL(wood.file, town), Buffer.from(numbers.buffer));
}
fs.writeFileSync(new URL('land.bin', town), Buffer.from(out.buffer));
fs.writeFileSync(new URL('land.json', town), JSON.stringify({note: '街區的地面：每 step 公尺一格的高度（公分，int16）。x 東、z 南；由北到南一列一列，每列由西到東。tools/scenery/land.mjs 產生',
	file: 'land.bin', x0: Out.x0, z0: Out.z0, step: 1, columns: Out.columns, rows: Out.rows}, null, '\t') + '\n');
console.log(`land.bin: ${Out.columns} x ${Out.rows}, ${floors.length} floors and ${pavings.length} paved areas, ${Math.min(...out) / 100} to ${Math.max(...out) / 100} m`);
