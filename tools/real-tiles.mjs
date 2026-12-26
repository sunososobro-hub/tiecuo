// Real map tiles of one place, saved for pictures: TILES=<file> node tools/preview.mjs ... (FLAT_LAND=1, the made-up hills are not there).
//   node tools/real-tiles.mjs <file.json> <lat> <lon> [tiles around, 2]      needs curl; reads the game's own tiles, © OpenStreetMap
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {PMTiles} from 'pmtiles';

const base = 'https://tiecuo-map.sunososobro.workers.dev/';
const [, , out, lat, lon, around = 2] = process.argv;
const curl = args => execFileSync('curl', ['-sSf', ...args], {maxBuffer: 1e8});
const map = JSON.parse(curl([base + 'v/map.json']));
const archive = new PMTiles({
	getKey: () => base,
	getBytes: async (offset, length) => ({data: new Uint8Array(curl(['-r', `${offset}-${offset + length - 1}`, base + map.file])).buffer})
});
const n = 2 ** 16, rad = +lat * Math.PI / 180;
const cx = Math.floor((+lon + 180) / 360 * n), cy = Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n);
const tiles = {};

for (let i = -around; i <= +around; i++) {
	for (let j = -around; j <= +around; j++) {
		const tile = await archive.getZxy(16, cx + i, cy + j);
		if (tile) tiles[`${cx + i}/${cy + j}`] = Buffer.from(tile.data).toString('base64');
	}
}

fs.writeFileSync(out, JSON.stringify({timestamp: map.timestamp, tiles}));
console.log(Object.keys(tiles).length, 'tiles');
