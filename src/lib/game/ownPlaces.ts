import fetchVectorTile, {getOwnMapInfo} from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {distanceAndBearing, parsePlaces, Place, toPlaces} from "./survival";
import type {ShopType} from "./supplies";
import {getShopKind, ShopKindName} from "./shopKinds";
import type {CellKind} from "./ledger";
import type {Facility, FacilityKind} from "./mapGuide";
import MathUtils from "../math/MathUtils";

// The places with supplies from the `supply` layer of our own map tiles (tools/map/profile.py of mapmoor, #80), and those with a
// building of their own (#243): from `supply` too, and from `shops`, which holds the kinds that have no supplies

import getMapmoor from "~/lib/mapmoor";
const Zoom = 14;
const MaxPlaces = 300;
const MetresPerDegree = 111320;
const OsmTypes = ['node', 'way', 'relation'];

const tileX = (lon: number): number => Math.floor((lon + 180) / 360 * 2 ** Zoom);
const tileY = (lat: number): number => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** Zoom);

/** Tiles asked for lately, for the two who read them */
const recent: Map<string, Promise<any>> = new Map();
const MaxRecent = 16;

async function readLayers(x: number, y: number): Promise<any[] | null> {
	const key = `${x}/${y}`;

	if (!recent.has(key)) {
		const asked = fetchVectorTile(x, y, Zoom).then(data => data ? getMapmoor().readVectorTileLayers(data).layers : null);

		// Nothing also comes back when the answer took too long: the next one asks again
		asked.then(layers => layers || recent.delete(key), () => recent.delete(key));
		recent.set(key, asked);

		if (recent.size > MaxRecent) {
			recent.delete(recent.keys().next().value);
		}
	}

	return recent.get(key);
}

async function readTile(x: number, y: number, name: string): Promise<any[]> {
	const layer = (await readLayers(x, y))?.find((l: any) => l.name === name);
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
			tiles.push(readTile(x, y, 'supply'));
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

/** All the places of some kind within the radius (metres), in map units. Throws 連不上 when our own map can't be reached */
export async function readFacilities(
	lat: number, lon: number, radius: number, kindOf: (tags: Record<string, unknown>) => FacilityKind | null
): Promise<Facility[]> {
	if (!await getOwnMapInfo()) {
		throw new Error('連不上');
	}

	const north = radius / MetresPerDegree;
	const east = north / Math.cos(lat * Math.PI / 180);
	const found = new Map<string, Facility>();
	const columns = Array.from({length: tileX(lon + east) - tileX(lon - east) + 1}, (_, i) => tileX(lon - east) + i);
	const rows = Array.from({length: tileY(lat - north) - tileY(lat + north) + 1}, (_, i) => tileY(lat + north) + i);

	// a column of the map at a time: each tile is read twice, and only so many are remembered
	for (const x of columns) {
		if ((await Promise.all(rows.map(y => readLayers(x, y)))).some(layers => !layers)) {
			throw new Error('連不上');
		}

		// some are in both
		for (const {id, tags, ...at} of (await Promise.all(rows.flatMap(y => ['supply', 'shops'].map(name => readTile(x, y, name))))).flat()) {
			const kind = kindOf(tags);

			if (kind && distanceAndBearing(lat, lon, at.lat, at.lon).distance <= radius) {
				const spot = MathUtils.degrees2meters(at.lat, at.lon);

				found.set(String(id), {id: String(id), kind, x: spot.x, z: spot.y});
			}
		}
	}

	return [...found.values()];
}

/** 估：格子中心多遠內算數，公尺；幾間店以下算鄉下 */
const CellReach = 400;
const RuralShops = 3;

/** What the cell around this centre is, from the map alone, so every device says the same. Throws 連不上 */
export async function readCellKind(lat: number, lon: number): Promise<CellKind> {
	if (!await getOwnMapInfo()) {
		throw new Error('連不上');
	}

	const north = CellReach / MetresPerDegree;
	const east = north / Math.cos(lat * Math.PI / 180);
	const tiles: Promise<any[]>[] = [];

	for (let x = tileX(lon - east); x <= tileX(lon + east); x++) {
		for (let y = tileY(lat + north); y <= tileY(lat - north); y++) {
			if (!await readLayers(x, y)) {
				throw new Error('連不上');
			}

			tiles.push(readTile(x, y, 'supply'), readTile(x, y, 'shops'));
		}
	}

	const near = (await Promise.all(tiles)).flat()
		.filter(e => distanceAndBearing(lat, lon, e.lat, e.lon).distance <= CellReach);

	return kindOfCell(near.map(e => e.tags));
}

export function kindOfCell(tags: Record<string, string>[]): CellKind {
	const isHot = tags.some(({amenity, railway}) =>
		amenity === 'hospital' || amenity === 'marketplace' || railway === 'station' || railway === 'halt');

	if (isHot) {
		return 'hot';
	}

	return tags.length < RuralShops ? 'rural' : 'home';
}

/** How many tiles of about 2.2 km `findNearest` goes out, at most */
const MaxRings = 7;

/** The nearest place of this kind, however far within some 15 km; null when there is none. For ?debug (#338) */
export async function findNearest(lat: number, lon: number, shop: ShopType): Promise<Place | null> {
	if (!await getOwnMapInfo()) {
		throw new Error('連不上');
	}

	const [cx, cy] = [tileX(lon), tileY(lat)];
	const away = (place: Place): number => distanceAndBearing(lat, lon, place.lat, place.lon).distance;
	let best: Place = null;

	for (let ring = 0; ring <= MaxRings; ring++) {
		const tiles: Promise<any[]>[] = [];

		for (let x = cx - ring; x <= cx + ring; x++) {
			for (let y = cy - ring; y <= cy + ring; y++) {
				if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) === ring) {
					tiles.push(readTile(x, y, 'supply'));
				}
			}
		}

		const hadOne = best !== null;

		for (const place of toPlaces({elements: (await Promise.all(tiles)).flat()})) {
			if (place.shop === shop && (!best || away(place) < away(best))) {
				best = place;
			}
		}

		// one just over the edge of the next ring can still be nearer
		if (hadOne) {
			break;
		}
	}

	return best;
}

/** A place with a building of its own */
export interface ShopSite {
	kind: ShopKindName;
	/** Its number on the map, the same for good */
	id: number;
	lat: number;
	lon: number;
	tags: Record<string, string>;
}

/**
 * All the shops, banks, stations ... of the part of the map around the point: a tile of level 14, about 2.2 km wide.
 * Throws 連不上 when there is no answer, which is not the same as no shops
 */
export async function readShopSites(lat: number, lon: number): Promise<{key: string; sites: ShopSite[]}> {
	if (!await getOwnMapInfo()) {
		throw new Error('連不上');
	}

	const [x, y] = [tileX(lon), tileY(lat)];

	if (!await readLayers(x, y)) {
		throw new Error('連不上');
	}

	const found = (await Promise.all(['supply', 'shops'].map(name => readTile(x, y, name)))).flat();
	const sites = new Map<string, ShopSite>();

	for (const {type, id, tags, ...at} of found) {
		const kind = getShopKind(tags);

		if (kind) {
			sites.set(`${type}${id}`, {kind, id, tags, lat: at.lat, lon: at.lon});
		}
	}

	return {key: getShopTile(lat, lon), sites: Array.from(sites.values())};
}

/** Which part of the map `readShopSites` answers for */
export const getShopTile = (lat: number, lon: number): string => `${tileX(lon)}/${tileY(lat)}`;
