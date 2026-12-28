// Look into a fresh cut before it goes to R2, and compare it with what the server of Streets GL gives for the same tiles.
//   node tools/map/check.mjs map.pmtiles      writes timestamp.txt; fails when tiles are missing or a whole kind of thing is gone
import {openAsBlob, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {PMTiles, FileSource} from 'pmtiles';

const require = createRequire(import.meta.url);
const {default: Pbf} = await import('pbf');
const source = readFileSync(new URL('../../src/lib/tile-processing/vector/providers/pbf/vector_tile.js', import.meta.url), 'utf8');
const Tile = new Function('exports', 'require', source + ';return exports.Tile || Tile')({}, require);

const Original = 'https://tiles.streets.gl/vector';
const Samples = 12;         // tiles of zoom 16 to compare, spread over the area
const MinShare = 0.7;       // OpenStreetMap changes between the two cuts, so not the same, but never far less

const path = process.argv[2];
const archive = new PMTiles(new FileSource(new File([await openAsBlob(path)], path)));
const header = await archive.getHeader();
const metadata = await archive.getMetadata();
const {name} = JSON.parse(readFileSync(new URL('area.json', import.meta.url)));

const tileX = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const tileY = (lat, z) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);

function count(data, into) {
	for (const layer of Tile.read(new Pbf(data)).layers) {
		for (const {tags} of layer.features) {
			let type = '';

			for (let i = 0; i < tags.length; i += 2) {
				if (layer.keys[tags[i]] === 'type') {
					type = layer.values[tags[i + 1]].string_value;
				}
			}

			const kind = `${layer.name}/${type}`;
			into[kind] = (into[kind] ?? 0) + 1;
		}
	}
}

const time = metadata['planetiler:osm:osmosisreplicationtime'];

if (!time) {
	throw new Error('The cut does not say how old its data is');
}

writeFileSync('timestamp.txt', time);
console.log(`${name}: ${header.numAddressedTiles} tiles, zoom ${header.minZoom} to ${header.maxZoom}, data of ${time}`);

// Sample inside the places that have data (Taiwan and Kanto), not the ocean between them.
const Areas = [[118.0, 21.7, 122.2, 26.5], [138.5, 35.2, 140.9, 36.9]];
const own = {}, original = {};
let compared = 0;

for (let i = 0; i < Samples * Areas.length; i++) {
	const [w, s, e, n] = Areas[i % Areas.length];
	const [x0, x1, y0, y1] = [tileX(w, 16), tileX(e, 16), tileY(n, 16), tileY(s, 16)];
	const j = Math.floor(i / Areas.length);
	const x = x0 + Math.floor((x1 - x0) * (j + 0.5) / Samples);
	const y = y0 + Math.floor((y1 - y0) * ((j * 5) % Samples + 0.5) / Samples);
	const [mine, theirs] = await Promise.all([archive.getZxy(16, x, y), fetch(`${Original}/16/${x}/${y}`).catch(() => null)]);

	if (!theirs?.ok) {
		console.log(`16/${x}/${y}: no answer from Streets GL (${theirs?.status})`);
		continue;
	}

	const data = await theirs.arrayBuffer();

	if (!mine) {
		console.log(`16/${x}/${y}: not in our cut, ${data.byteLength} bytes there`);
	} else {
		count(mine.data, own);
	}

	count(data, original);
	compared++;
}

let bad = compared === 0 ? ['nothing to compare with'] : [];

for (const kind of [...new Set([...Object.keys(own), ...Object.keys(original)])].sort()) {
	const [a, b] = [own[kind] ?? 0, original[kind] ?? 0];
	console.log(`${kind.padEnd(28)} ours ${String(a).padStart(5)}   theirs ${String(b).padStart(5)}`);

	if (b >= 10 && a < b * MinShare) {
		bad.push(kind);
	}
}

if (bad.length) {
	console.error('Far less than Streets GL has:', bad.join(', '));
	process.exit(1);
}
