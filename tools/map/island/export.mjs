// Takes what this map needs out of the source of the island: its heights as tiles, its lines and places as numbers (#1031).
//   node tools/map/island/export.mjs <source .js>      writes heights.pmtiles and shape.json next to this file
// The source is not in this repository. It is only read: run it again when the island has changed, then build.mjs.
// Heights are uint16, (height + 100) * 50 with the sea at 0, 0 = not of the island; each row as differences from the pixel to
// its left, as tools/dem/build.py. 512 x 512, zoom 13 (9.6 Mercator meters, the sea floor too), 12 and 9 (land, 0 for the sea).
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {writeArchive} from './pmtiles.mjs';
import {Box, SeaLevel, tilesOf, toLocal} from './project.mjs';

const Size = 512, Offset = 100, Steps = 50;
/** Off the reefs of the east coast, facing Taiwan, a shelf of shallow water, then it falls away as everywhere. Meters, z from north to south */
const Shelf = {z0: -1560, z1: -640, ease: 150, width: 150, shallow: 2, deep: 6, fall: 0.25, floor: 26};

const context = vm.createContext({location: {search: '', hash: '', href: 'http://localhost/'}, URLSearchParams, console, Math});
vm.runInContext(readFileSync(process.argv[2], 'utf8') +
	';this.out={height:bi_rawY,coastD:bi_coastD,coast:BI_COAST,ring:BI_RING,stream:BI_BEIXI,trail:BI_TRAIL,lake:BI_TIANCHI,foot:BI_FOOT,peak:I2_PEAK}', context);
const {height, coastD, coast, ring, stream, trail, lake, foot, peak} = context.out;

const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const isEast = (x, z) => x > peak.x + 400 ? smooth((z - Shelf.z0 + Shelf.ease) / Shelf.ease) * smooth((Shelf.z1 + Shelf.ease - z) / Shelf.ease) : 0;

/** Meters above the sea */
function heightAt(x, z) {
	const out = coastD(x, z);

	if (out <= 0) return Math.max(0, height(x, z) - SeaLevel);

	const usual = Math.max(-Shelf.floor, Math.min(0, height(x, z) - SeaLevel));
	const share = isEast(x, z);

	if (share === 0) return usual;

	const depth = out < 15 ? Shelf.shallow * smooth(out / 15) :
		out < Shelf.width ? Shelf.shallow + (Shelf.deep - Shelf.shallow) * smooth((out - 15) / (Shelf.width - 15)) :
			Math.min(Shelf.floor, Shelf.deep + (out - Shelf.width) * Shelf.fall);

	return usual + (-depth - usual) * share;
}

const tiles = [];

for (const zoom of [9, 12, 13]) {
	for (const [, tileX, tileY] of tilesOf(zoom)) {
		const rows = new Uint16Array(Size * Size);
		let used = 0;

		for (let row = 0; row < Size; row++) {
			let before = 0;

			for (let column = 0; column < Size; column++) {
				// The corners of the ground: column i lies at i / 512, row i at (i + 1) / 512. At zoom 12 the site makes one of two by two:
				// columns 2k and 2k + 1 give corner 2k, rows 2r and 2r + 1 corner 2r + 2, so these lie half a pixel to both sides of it
				const [atX, atY] = zoom === 12 ? [column - 0.5, row + 1.5] : [column, row + 1];
				const [x, z] = toLocal((tileX + atX / Size) / 2 ** zoom, (tileY + atY / Size) / 2 ** zoom);
				let value = 0;

				if (x >= Box.x0 && x <= Box.x1 && z >= Box.z0 && z <= Box.z1) {
					const meters = heightAt(x, z);
					if (!Number.isFinite(meters)) throw new Error(`no height at ${x}, ${z}`);
					value = zoom === 13 || meters > 0 ? Math.round((meters + Offset) * Steps) : 0;
				}

				rows[row * Size + column] = value - before;
				before = value;
				used += value ? 1 : 0;
			}
		}

		if (used) tiles.push([zoom, tileX, tileY, Buffer.from(rows.buffer)]);
	}
}

const file = name => fileURLToPath(new URL(name, import.meta.url));
const round = (values, digits = 1) => values.map(v => typeof v === 'number' ? Number(v.toFixed(digits)) : v);

writeArchive(file('heights.pmtiles'), tiles, {type: 0, metadata: {name: 'island heights', format: 'uint16 row differences', offset: Offset, steps: Steps}});
// The third number of a line is the height above the sea
writeFileSync(file('shape.json'), '{\n' + Object.entries({
	coast: coast.map(point => round(point)),
	ring: {width: ring.hw * 2, points: ring.pts.map(([x, z, y]) => round([x, z, y - SeaLevel], 2))},
	stream: {width: stream.w, points: stream.pts.map(([x, z, y]) => round([x, z, y - SeaLevel]))},
	trail: trail.map(([x, z, y]) => round([x, z, y - SeaLevel])),
	lake: {x: lake.x, z: lake.z, ax: lake.ax, az: lake.az, y: Number((lake.y - SeaLevel).toFixed(1))},
	places: Object.fromEntries(foot.map(({id, x, z, r}) => [id, {x, z, r}]))
}).map(([key, value]) => `"${key}": ${JSON.stringify(value)}`).join(',\n') + '\n}\n');
console.log(tiles.length, 'tiles of heights');
