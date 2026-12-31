// Writes a small PMTiles file (version 3, https://github.com/protomaps/PMTiles): one directory, gzip, the same bytes for the same tiles.
import {gzipSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
import {zxyToTileId} from 'pmtiles';
import {Box, toWorld} from './project.mjs';

const gzip = data => {
	const out = gzipSync(data, {level: 9});
	out[9] = 255;                                       // the system it was made on
	return out;
};

function varints(values) {
	const out = [];

	for (let value of values) {
		while (value >= 128) {
			out.push(value % 128 + 128);
			value = Math.floor(value / 128);
		}
		out.push(value);
	}

	return Buffer.from(out);
}

const toDegrees = ([u, v]) => [u * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180 / Math.PI];

/** @param tiles [zoom, x, y, bytes][]; type: 1 for vector tiles, 0 for anything else */
export function writeArchive(path, tiles, {type, metadata}) {
	const all = tiles.map(([zoom, x, y, bytes]) => ({id: zxyToTileId(zoom, x, y), zoom, bytes: gzip(bytes)})).sort((a, b) => a.id - b.id);
	const offsets = all.map(() => 0);
	all.forEach((tile, i) => offsets[i] = i ? offsets[i - 1] + all[i - 1].bytes.length : 0);

	const directory = gzip(varints([
		all.length,
		...all.map(({id}, i) => i ? id - all[i - 1].id : id),
		...all.map(() => 1),
		...all.map(({bytes}) => bytes.length),
		...all.map((_, i) => i ? 0 : offsets[0] + 1)      // 0: right behind the one before
	]));
	const about = gzip(Buffer.from(JSON.stringify(metadata)));
	const data = Buffer.concat(all.map(({bytes}) => bytes));
	const header = Buffer.alloc(127);
	const [west, north] = toDegrees(toWorld(Box.x0, Box.z0));
	const [east, south] = toDegrees(toWorld(Box.x1, Box.z1));
	const zooms = all.map(({zoom}) => zoom);
	const start = 127 + directory.length;

	if (start > 16384) throw new Error('too many tiles for one directory');

	header.write('PMTiles');
	header[7] = 3;
	[127, directory.length, start, about.length, start + about.length, 0, start + about.length, data.length, all.length, all.length, all.length]
		.forEach((value, i) => header.writeBigUInt64LE(BigInt(value), 8 + i * 8));
	header.set([1, 2, 2, type, Math.min(...zooms), Math.max(...zooms)], 96);      // clustered, gzip, gzip
	[west, south, east, north].forEach((value, i) => header.writeInt32LE(Math.round(value * 1e7), 102 + i * 4));
	header[118] = Math.max(...zooms);
	header.writeInt32LE(Math.round((west + east) / 2 * 1e7), 119);
	header.writeInt32LE(Math.round((south + north) / 2 * 1e7), 123);
	writeFileSync(path, Buffer.concat([header, directory, about, data]));
}
