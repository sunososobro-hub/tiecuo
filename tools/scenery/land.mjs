// The ground of the town and of the mountain trail of the island (#1194): node tools/scenery/land.mjs   after a change to the floors of an area
//   heights.bin (meters of the scene it came from, x -80 to 70, z -110 to 170, one each meter, centimeters as int16), hill.bin (the mountain, in
//   the squares the ground is drawn in, see `Hill`), <block>.bin (parks and courts on ground of their own, the same squares, `Blocks`), and the floors and ways of src/resources/reserved/town/*.json, and their files of paving
//   -> land.bin, hill.bin, the blocks and land.json there. Both run into the heights of the island (tools/map/island) at their edges.
//   The rivers of an area (`water`) are dug, and what is rooted in the ground (`wood.rooted`) is set down on it: its heights in the area's file of trees are written anew.
// The ground is drawn in squares of 2.2 m: their corners are lowered until none of it covers a floor, and no more than that.
import fs from 'node:fs';
import {createRequire} from 'node:module';

const {PMTiles} = createRequire(import.meta.url)('pmtiles');
const root = new URL('../../', import.meta.url);
const town = new URL('src/resources/reserved/town/', root);
const Lift = 4;
const readNumbers = url => new Int16Array(new Uint8Array(fs.readFileSync(url)).buffer);
const Given = {x0: -80, z0: -110, columns: 151, rows: 281};
const Out = {x0: -86, z0: -106, columns: 191, rows: 277};
const given = readNumbers(new URL('heights.bin', import.meta.url));
const names = fs.readdirSync(town).filter(name => name.endsWith('.json') && name !== 'land.json');
// beside them lie the people, what there is to do and the lots
const areas = names.map(name => ({name, ...JSON.parse(fs.readFileSync(new URL(name, town), 'utf8'))})).filter(area => area.floors);
const floors = areas.flatMap(area => area.floors);
// a way through the mountain has the land over it
const ways = areas.flatMap(area => area.under || area.laid ? [] : area.ways ?? []);
const pavings = areas.filter(area => area.paved).map(({paved}) => ({...paved, base: paved.base ?? 0, heights: readNumbers(new URL(paved.file, town))}));
const waters = areas.filter(area => area.water).map(area => area.water);

const mapmoor = new Function(`${fs.readFileSync(new URL('mapmoor/mapmoor.js', root), 'utf8')};return Mapmoor`)();
const file = fs.readFileSync(new URL('tools/map/island/heights.pmtiles', root));
const archive = new PMTiles({getKey: () => 'heights', getBytes: async (at, length) => ({data: new Uint8Array(file.subarray(at, at + length)).buffer})});
// the same as src/lib/scenery/island.ts
const island = mapmoor.createExtraLand({origin: {x: 60, z: -950, lat: 22.36, lon: 120.44}, box: {x0: -1690, x1: 1380, z0: -2380, z1: 652},
	getHeightTile: async (zoom, x, y) => (await archive.getZxy(zoom, x, y))?.data ?? null});
await island.loadFine();

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const smooth = t => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1));
const getIsland = (x, z) => {
	const on = island.toMap(x, z);
	return island.getLand(on.x, on.z) ?? 0;
};

// The ground as it is drawn: corners every 256th of a tile of zoom 16, two triangles between four of them. Here in meters of the island
const first = island.toMap(0, 0), scale = island.toMap(1, 0).z - first.z;
const Cell = 40075016.68 / 65536 / 256 / scale, [cornerX, cornerZ] = [-(first.z / scale % Cell), first.x / scale % Cell];

/** The mountain lies in these squares, from the corner `i0`, `j0` on. Its heights are in 1/40 of a meter: an int16 of centimeters ends at 327 m */
const Hill = {i0: -155, j0: -593, columns: 314, rows: 584, unit: 0.025};
/** Meters over which the mountain runs into the heights of the island at its west, east, north and south edge */
const HillEase = [25, 25, 25, 14];
const hillGiven = readNumbers(new URL('hill.bin', import.meta.url));
const hillX = i => cornerX + (Hill.i0 + i) * Cell, hillZ = j => cornerZ + (Hill.j0 + j) * Cell;
const hill = new Float64Array(Hill.columns * Hill.rows);
for (let j = 0, at = 0; j < Hill.rows; j++) for (let i = 0; i < Hill.columns; i++, at++) {
	const [x, z] = [hillX(i), hillZ(j)], now = getIsland(x, z);
	const share = [i, Hill.columns - 1 - i, j, Hill.rows - 1 - j].reduce((share, cells, side) => share * smooth(cells * Cell / HillEase[side]), 1);
	// where the map has the sea its ground stays at 0
	hill[at] = now < 0.05 ? now : now + (hillGiven[at] * Hill.unit + Lift - now) * share;
}
/** Where the scene raised or flattened the ground for a park or a court: blocks of it in the same squares as the mountain, `<name>.bin` */
const Blocks = [
	{name: 'park', i0: -247, j0: -46, columns: 66, rows: 103},
	{name: 'sports', i0: -365, j0: -113, columns: 119, rows: 129},
	{name: 'court', i0: -572, j0: -334, columns: 28, rows: 24}
];
/** Meters over which a block runs into the heights of the island at its edges */
const BlockEase = 12;
const blocks = Blocks.map(block => {
	const given = readNumbers(new URL(`${block.name}.bin`, import.meta.url));
	const x = i => cornerX + (block.i0 + i) * Cell, z = j => cornerZ + (block.j0 + j) * Cell;
	const heights = new Float64Array(block.columns * block.rows);
	for (let j = 0, at = 0; j < block.rows; j++) for (let i = 0; i < block.columns; i++, at++) {
		const now = getIsland(x(i), z(j));
		const share = [i, block.columns - 1 - i, j, block.rows - 1 - j].reduce((share, cells) => share * smooth(cells * Cell / BlockEase), 1);
		// where the map has the sea its ground stays at 0
		heights[at] = now < 0.05 ? now : now + (given[at] / 100 + Lift - now) * share;
	}
	return {...block, heights, x0: x(0), z0: z(0)};
});
/** The land around the town: the mountain or a block, where one of them is, or the island */
function getAround(x, z) {
	for (const {x0, z0, columns, rows, heights} of blocks) {
		const [u, v] = [(x - x0) / Cell, (z - z0) / Cell], [i, j] = [Math.floor(u), Math.floor(v)];
		if (i >= 0 && j >= 0 && i < columns - 1 && j < rows - 1) {
			const at = j * columns + i;
			return (heights[at] * (1 - u + i) + heights[at + 1] * (u - i)) * (1 - v + j) + (heights[at + columns] * (1 - u + i) + heights[at + columns + 1] * (u - i)) * (v - j);
		}
	}
	const [u, v] = [(x - hillX(0)) / Cell, (z - hillZ(0)) / Cell], [i, j] = [Math.floor(u), Math.floor(v)];
	if (i < 0 || j < 0 || i > Hill.columns - 2 || j > Hill.rows - 2) return getIsland(x, z);
	const at = j * Hill.columns + i;
	return (hill[at] * (1 - u + i) + hill[at + 1] * (u - i)) * (1 - v + j) + (hill[at + Hill.columns] * (1 - u + i) + hill[at + Hill.columns + 1] * (u - i)) * (v - j);
}

/** Beyond the seawall the ground is the island's own, which the map's beach and sea were cut from */
const getGiven = (x, z) => given[clamp(z - Given.z0, 0, Given.rows - 1) * Given.columns + clamp(Math.round(clamp(x, -80, 64)) - Given.x0, 0, Given.columns - 1)] / 100 + Lift;
/** To the north the yard of the temple ends, and the trail leaves it: from there on the mountain has the say */
const getShare = (x, z) => smooth((x + 80) / 30) * (1 - smooth((x - 52) / 12)) * smooth((z + 88) / 12) * (1 - smooth((z - 142) / 10));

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

const pads = areas.flatMap(area => area.pads ?? []);
/** A house on a slope has its ground made flat */
const level = (land, x, z) => pads.reduce((land, {at, turn, half, y, ease}) => {
	const [dx, dz] = [x - at[0], z - at[1]], [u, v] = [dx * Math.cos(turn) - dz * Math.sin(turn), dx * Math.sin(turn) + dz * Math.cos(turn)];
	return land + (y - land) * (1 - smooth(Math.hypot(Math.max(0, Math.abs(u) - half[0]), Math.max(0, Math.abs(v) - half[1])) / ease));
}, land);

/** Where a road crosses a river on a bridge the land goes on, under the deck: the cars of the map drive on the ground. Null elsewhere */
const getDam = (x, z) => waters.flatMap(({dams = []}) => dams).reduce((found, {x0, x1, z0, z1, y0, y1}) => (
	x < x0 || x > x1 || z < z0 || z > z1 ? found : y0 + (y1 - y0) * (z - z0) / (z1 - z0)), null);

/** The land at a place with the bed of the river in it. `isLand`: the map has land there, not the sea, whose ground stays at 0 */
function dig(land, x, z, isLand) {
	const river = getRiver(x, z), dam = getDam(x, z);
	if (river && isLand) {
		const bed = river.level - Deep;
		if (river.edge < Beyond) land = Math.min(land, bed);
		else if (river.edge < Beyond + river.bank) land = Math.min(land, bed + (land - bed) * smooth((river.edge - Beyond) / river.bank));
	}
	return dam ?? land;
}

for (let j = 0, at = 0; j < Hill.rows; j++) for (let i = 0; i < Hill.columns; i++, at++) hill[at] = dig(hill[at], hillX(i), hillZ(j), getIsland(hillX(i), hillZ(j)) > 0.05);
const land = new Float64Array(Out.columns * Out.rows);
for (let j = 0, at = 0; j < Out.rows; j++) for (let i = 0; i < Out.columns; i++, at++) {
	const [x, z] = [Out.x0 + i, Out.z0 + j], now = getAround(x, z);
	land[at] = dig(level(now + (getGiven(x, z) - now) * getShare(x, z), x, z), x, z, getIsland(x, z) > 0.05 || x < 60);
}
const out = Int16Array.from(land, height => Math.round(height * 100));

const readDug = (x, z) => {
	const [i, j] = [clamp(Math.floor(x - Out.x0), 0, Out.columns - 2), clamp(Math.floor(z - Out.z0), 0, Out.rows - 2)], [u, v] = [x - Out.x0 - i, z - Out.z0 - j], at = j * Out.columns + i;
	return ((out[at] * (1 - u) + out[at + 1] * u) * (1 - v) + (out[at + Out.columns] * (1 - u) + out[at + Out.columns + 1] * u) * v) / 100;
};
/** The game reads the town's file where it has one (src/lib/scenery/town.ts `readLand`), then the mountain's */
const isInTown = (x, z) => x >= Out.x0 && z >= Out.z0 && x < Out.x0 + Out.columns - 1 && z < Out.z0 + Out.rows - 1;
const corners = new Map();
const getCorner = (i, j) => {
	const key = i * 65536 + j;
	if (!corners.has(key)) {
		const [x, z] = [cornerX + i * Cell, cornerZ + j * Cell];
		corners.set(key, {i, j, x, z, height: isInTown(x, z) ? readDug(x, z) : getAround(x, z)});
	}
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
/** A deck ends in a rim or a step that wants to be seen too: so much further the land stays below it. Meters */
const Rim = {way: 0.35, round: 1.3};
/** Every half meter of a way, `side` of them to both sides of its middle */
function* walkWay({half: own, line}) {
	const half = own + Rim.way;
	for (let i = 1; i < line.length; i++) {
		const [ax, az, ay] = line[i - 1], [bx, bz, by] = line[i], length = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(length * 2));
		for (let k = 0; k <= steps; k++) for (let side = -half; side <= half + 0.01; side += half / 3) {
			const t = k / steps;
			yield [ax + (bx - ax) * t - (bz - az) / length * side, az + (bz - az) * t + (bx - ax) / length * side, ay + (by - ay) * t];
		}
	}
}
/** Below paving and below water, for the corners of the drawn ground. Meters */
const Clear = 0.14;
for (let round = 0; round < 3; round++) {
	for (const {x0, z0, step, columns, heights, base} of pavings) heights.forEach((h, at) => h !== -32768 && keepBelow(x0 + at % columns * step, z0 + Math.floor(at / columns) * step, h / 100 + base - Clear));
	for (const {x0, x1, z0, z1, y, y1 = y, along, round} of floors) {
		const wide = round ? Rim.round : 0;
		for (let z = z0 - wide; z <= z1 + wide; z += 0.5) for (let x = x0 - wide; x <= x1 + wide; x += 0.5) if (!round || Math.hypot(x - (x0 + x1) / 2, z - (z0 + z1) / 2) <= (x1 - x0) / 2 + wide) keepBelow(x, z, y + (y1 - y) * (along === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0)) - Clear);
	}
	for (const way of ways) for (const [x, z, y] of walkWay(way)) keepBelow(x, z, y - Clear);
	for (const {line} of waters) {
		const [x0, x1, z0, z1] = [0, 1].flatMap(k => [Math.min, Math.max].map((pick, side) => Math.round(pick(...line.map(point => point[k] + (side ? 1 : -1) * (point[2] + 1)))))) ;
		for (let z = z0; z <= z1; z += 0.5) for (let x = x0; x <= x1; x += 0.5) {
			const river = getRiver(x, z);
			if (river && river.edge < 0.1 && getDam(x, z) === null && getDam(x - 1.4, z) === null && getDam(x + 1.4, z) === null && getIsland(x, z) > 0.05) keepBelow(x, z, river.level - Clear);
		}
	}
}
for (const {i: column, j: row, x, z, height} of corners.values()) {
	const [hi, hj] = [column - Hill.i0, row - Hill.j0];
	if (hi >= 0 && hj >= 0 && hi < Hill.columns && hj < Hill.rows) hill[hj * Hill.columns + hi] = Math.min(hill[hj * Hill.columns + hi], height);
	const [i, j] = [Math.floor(x - Out.x0), Math.floor(z - Out.z0)], [u, v] = [x - Out.x0 - i, z - Out.z0 - j], most = height * 100 - 1;
	if (!isInTown(x, z) || readDug(x, z) - height < 0.005) continue;
	const cells = [[0, (1 - u) * (1 - v)], [1, u * (1 - v)], [Out.columns, (1 - u) * v], [Out.columns + 1, u * v]].map(([at, share]) => [j * Out.columns + i + at, share]);
	const over = cells.reduce((sum, [at, share]) => sum + Math.max(0, out[at] - most) * share, 0), under = cells.reduce((sum, [at, share]) => sum + Math.max(0, most - out[at]) * share, 0);
	for (const [at] of cells) if (out[at] > most) out[at] = Math.floor(most + (out[at] - most) * under / over);
}
corners.clear();

/** In a wall, a pedestal or a figure of its own area. Round ones are trunks: a tree has its own */
const isWalled = (solids, x, y, z) => solids.some(solid => {
	const [bottom, top] = solid.slice(-2);
	if (solid.length === 5 || y + 1 < bottom || y > top) return false;
	const ring = solid.length === 10 ? [0, 2, 4, 6].map(i => [solid[i], solid[i + 1]]) : [[solid[0], solid[1]], [solid[2], solid[1]], [solid[2], solid[3]], [solid[0], solid[3]]];
	const sides = ring.map(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % 4]; return Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax)); });
	return Math.abs(sides.reduce((sum, side) => sum + side, 0)) === 4;
});

// What grows out of the ground stands on it, a little in it. On a cliff with a niche in it that may be the floor of the niche: none is left in what stands there
for (const {name, wood, solids} of areas) {
	if (!wood) continue;
	const numbers = readNumbers(new URL(wood.file, town)), [x0, y0, z0] = wood.middle ?? [0, 0, 0];
	const kept = [], left = {};
	let at = 0;
	for (const [slot, count] of Object.entries(wood.kinds)) for (let i = 0; i < count; i++, at += 6) {
		const [x, z] = [x0 + numbers[at] / 100, z0 + numbers[at + 2] / 100];
		if (wood.rooted.includes(slot)) numbers[at + 1] = Math.round((Math.min(...getDrawn(x, z)) - 0.12 - y0) * 100);
		if (wood.rooted.includes(slot) && isWalled(solids, x, y0 + numbers[at + 1] / 100, z)) continue;
		kept.push(...numbers.subarray(at, at + 6));
		left[slot] = (left[slot] ?? 0) + 1;
	}
	fs.writeFileSync(new URL(wood.file, town), Buffer.from(Int16Array.from(kept).buffer));
	if (kept.length === numbers.length) continue;
	const url = new URL(name, town), text = fs.readFileSync(url, 'utf8'), write = kinds => `"kinds": {${Object.entries(kinds).map(([slot, count]) => `"${slot}": ${count}`).join(', ')}}`;
	if (!text.includes(write(wood.kinds))) throw new Error(`The trees of ${name} are not where they are looked for`);
	fs.writeFileSync(url, text.replace(write(wood.kinds), write(left)));
	console.log(`${name}: ${(numbers.length - kept.length) / 6} trees stood in something`);
}
fs.writeFileSync(new URL('land.bin', town), Buffer.from(out.buffer));
fs.writeFileSync(new URL('hill.bin', town), Buffer.from(Int16Array.from(hill, height => Math.floor(height / Hill.unit)).buffer));
for (const {name, heights} of blocks) fs.writeFileSync(new URL(`${name}.bin`, town), Buffer.from(Int16Array.from(heights, height => Math.round(height * 100)).buffer));
fs.writeFileSync(new URL('land.json', town), JSON.stringify({note: '街區、登山步道和海邊公園的地面：每 step 公尺一格的高度（int16，一單位 unit 公尺）。x 東、z 南；由北到南一列一列，每列由西到東；幾份重疊的地方用前面那份。tools/scenery/land.mjs 產生',
	lands: [
		{file: 'land.bin', x0: Out.x0, z0: Out.z0, step: 1, columns: Out.columns, rows: Out.rows, unit: 0.01},
		{file: 'hill.bin', x0: hillX(0), z0: hillZ(0), step: Cell, columns: Hill.columns, rows: Hill.rows, unit: Hill.unit},
		...blocks.map(({name, x0, z0, columns, rows}) => ({file: `${name}.bin`, x0, z0, step: Cell, columns, rows, unit: 0.01}))
	]}, null, '\t') + '\n');
console.log(`land.bin: ${Out.columns} x ${Out.rows}, ${Math.min(...out) / 100} to ${Math.max(...out) / 100} m; hill.bin: ${Hill.columns} x ${Hill.rows}, to ${hill.reduce((a, b) => Math.max(a, b)).toFixed(1)} m; ` +
	`${floors.length} floors, ${ways.length} ways and ${pavings.length} paved areas`);
