import Pbf from 'pbf';
import fetchVectorTile, {getOwnMapInfo} from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {parsePlaces, Place} from "./survival";

// The places with supplies from the `supply` layer of our own map tiles (tools/map/profile.py, #80)

const proto = require('../tile-processing/vector/providers/pbf/vector_tile.js').Tile;
const Zoom = 14;
const MaxPlaces = 300;
const MetresPerDegree = 111320;
const OsmTypes = ['node', 'way', 'relation'];

const tileX = (lon: number): number => Math.floor((lon + 180) / 360 * 2 ** Zoom);
const tileY = (lat: number): number => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** Zoom);

async function readTile(x: number, y: number): Promise<any[]> {
	const data = await fetchVectorTile(x, y, Zoom);
	const layer = data && proto.read(new Pbf(data)).layers.find((l: any) => l.name === 'supply');
	const size = 2 ** Zoom;

	return (layer ? layer.features : []).map(({tags, geometry}: any) => {
		const map: Record<string, any> = {};

		for (let i = 0; i < tags.length; i += 2) {
			const value = layer.values[tags[i + 1]];
			map[layer.keys[tags[i]]] = value.string_value || value.int_value || value.uint_value || value.sint_value || 0;
		}

		// a point is one "move to": the command, then x and y zigzag encoded
		const unzig = (n: number): number => (n >>> 1) ^ -(n & 1);
		const worldX = (x + unzig(geometry[1]) / layer.extent) / size;
		const worldY = (y + unzig(geometry[2]) / layer.extent) / size;

		return {
			type: OsmTypes[map.osmType],
			id: Number(map.osmId),
			lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * worldY))) * 180 / Math.PI,
			lon: worldX * 360 - 180,
			tags: map
		};
	});
}

/** The nearest places within the radius (metres). Throws 連不上 when our own map can't be reached */
export default async function readPlaces(lat: number, lon: number, radius: number): Promise<Place[]> {
	if (!await getOwnMapInfo()) {
		throw new Error('連不上');
	}

	const north = radius / MetresPerDegree;
	const east = north / Math.cos(lat * Math.PI / 180);
	const tiles: Promise<any[]>[] = [];

	for (let x = tileX(lon - east); x <= tileX(lon + east); x++) {
		for (let y = tileY(lat + north); y <= tileY(lat - north); y++) {
			tiles.push(readTile(x, y));
		}
	}

	const away = (e: {lat: number; lon: number}): number =>
		Math.hypot(e.lat - lat, (e.lon - lon) * Math.cos(lat * Math.PI / 180)) * MetresPerDegree;
	const elements = (await Promise.all(tiles)).flat()
		.filter(e => away(e) <= radius)
		.sort((a, b) => away(a) - away(b))
		.slice(0, MaxPlaces);

	return parsePlaces({elements});
}
