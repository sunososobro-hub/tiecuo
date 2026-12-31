// Reads both files back and holds them against shape.json; nothing is stored in R2 when something is off (island.yml).
//   node tools/map/island/check.mjs
import {readFileSync} from 'node:fs';
import {PMTiles} from 'pmtiles';
import {Origin, tilesOf, toLocal, toWorld} from './project.mjs';

const read = name => readFileSync(new URL(name, import.meta.url));
const open = name => {
	const data = read(name);
	return new PMTiles({getKey: () => name, getBytes: async (offset, length) => ({data: new Uint8Array(data.subarray(offset, offset + length)).buffer})});
};
const shape = JSON.parse(read('shape.json'));
const failed = [];
const expect = (what, isTrue) => {
	console.log(isTrue ? 'ok  ' : 'FAIL', what);
	if (!isTrue) failed.push(what);
};

const Size = 512;
const heights = open('heights.pmtiles');
const loaded = new Map();
for (const [zoom, x, y] of [9, 12, 13].flatMap(zoom => [...tilesOf(zoom)])) {
	const rows = new Uint16Array((await heights.getZxy(zoom, x, y)).data);
	for (let i = 0; i < rows.length; i++) if (i % Size) rows[i] += rows[i - 1];
	loaded.set(`${zoom}/${x}/${y}`, rows);
}

/** Between the four pixels around a place, as the site does. Meters above the sea; NaN off the island */
function heightAt(x, z, zoom = 13) {
	const [u, v] = toWorld(x, z).map(w => w * 2 ** zoom * Size);
	const [i, j] = [Math.floor(u), Math.floor(v - 1)];
	const pixel = (column, row) => {
		const value = loaded.get(`${zoom}/${Math.floor(column / Size)}/${Math.floor(row / Size)}`)?.[row % Size * Size + column % Size];
		return value ? value / 50 - 100 : NaN;
	};
	const [s, t] = [u - i, v - 1 - j];
	return (pixel(i, j) * (1 - s) + pixel(i + 1, j) * s) * (1 - t) + (pixel(i, j + 1) * (1 - s) + pixel(i + 1, j + 1) * s) * t;
}

const back = toLocal(...toWorld(-1290, -700));
expect('its own meters and the world, there and back', Math.hypot(back[0] + 1290, back[1] + 700) < 0.001);
expect(`the peak is 682 m high (${heightAt(Origin.x, Origin.z).toFixed(1)})`, Math.abs(heightAt(Origin.x, Origin.z) - 682) < 0.1);

// The road, every 5 m: its deck against the ground. Under the two bridges the ground is lower
const off = [];
shape.ring.points.forEach(([ax, az, ay], i) => {
	const [bx, bz, by] = shape.ring.points[(i + 1) % shape.ring.points.length];
	const length = Math.hypot(bx - ax, bz - az);
	for (let s = 0; s < length; s += 5) {
		const [x, z, y] = [ax + (bx - ax) * s / length, az + (bz - az) * s / length, ay + (by - ay) * s / length];
		if (Math.hypot(x + 290, z + 1905) > 60 && !(Math.abs(x - 66) < 30 && z > 95 && z < 155)) off.push(Math.abs(heightAt(x, z) - y + 0.12));
	}
});
off.sort((a, b) => a - b);
expect(`the ground under the road: 95% within ${off[Math.floor(off.length * 0.95)].toFixed(3)} m, at most ${off.at(-1).toFixed(2)} m`, off[Math.floor(off.length * 0.95)] < 0.1 && off.at(-1) < 1);
// where the road runs right along the water its bank is up to 2 m high
const shore = shape.coast.map(([x, z]) => heightAt(x, z)).sort((a, b) => a - b);
expect(`the shore is at the sea (${shore[0].toFixed(1)} to ${shore.at(-1).toFixed(1)} m)`, shore[0] > -1 && shore[Math.floor(shore.length / 2)] < 0.5 && shore.at(-1) < 2.5);

const shelf = [30, 60, 100, 140].map(out => -heightAt(970 + out, -1100));
expect(`shallow water off the east coast: ${shelf.map(v => v.toFixed(1))} m deep`, shelf.every(v => v >= 1.9 && v <= 6.1));
expect('then the deep', heightAt(970 + 260, -1100) < -20);
expect('no land outside of the island', Number.isNaN(heightAt(-1800, -700)));
// 小琉球 keeps its own heights and houses: it ends at 120.392 east, and tiles of the map are whole
expect('no tile of the island holds any of 小琉球', [12, 13, 14, 15, 16].every(zoom => [...tilesOf(zoom)].every(([, x]) => x / 2 ** zoom * 360 - 180 > 120.4)));

const map = open('map.pmtiles');
const kinds = new Map();
for (const [zoom, x, y] of [13, 14, 15, 16].flatMap(zoom => [...tilesOf(zoom)])) {
	const text = Buffer.from((await map.getZxy(zoom, x, y)).data).toString('latin1');
	for (const kind of ['water', 'forest', 'sand', 'rock', 'tertiary', 'footway', 'stream', 'harbourLand', 'harbourBasin']) {
		if (text.includes(kind)) kinds.set(kind, (kinds.get(kind) ?? new Set()).add(zoom));
	}
}
console.log(Object.fromEntries([...kinds].map(([kind, zooms]) => [kind, [...zooms].join()])));
expect('all kinds are in the map', kinds.size === 9);

if (failed.length) process.exit(1);
