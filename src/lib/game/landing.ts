import MathUtils from "~/lib/math/MathUtils";
import {isInFuji} from "~/lib/tile-processing/vector/providers/fuji";
import fetchVectorTile, {getOwnMapInfo} from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import type {TilePoint} from "../../../mapmoor/vector";
import getMapmoor from "~/lib/mapmoor";

// Where somebody who typed coordinates comes down (#542): in Taiwan or around Mount Fuji (#668), on dry land, or not at all

const Zoom = 16;
const PolygonType = 3;

function isInsidePolygon(x: number, z: number, polygon: [number, number][]): boolean {
	let inside = false;

	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [xi, zi] = polygon[i];
		const [xj, zj] = polygon[j];

		if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) {
			inside = !inside;
		}
	}

	return inside;
}

/** [south, west, north, east]. The map file is a box that also holds the coast of Fujian, with nothing on it */
const Regions: [number, number, number, number][] = [
	[21.7, 120, 25.8, 122.2], // the main island, Ludao, Lanyu, the northern islets
	[23.1, 119.25, 23.9, 119.8], // Penghu
	[24.38, 118.28, 24.535, 118.51], // Kinmen
	[24.4, 118.2, 24.46, 118.28], // Lieyu
	[24.96, 119.42, 25.02, 119.49], // Wuqiu
	[26.12, 119.88, 26.28, 120.03], // Nangan and Beigan
	[25.93, 119.9, 26, 120], // Juguang
	[26.34, 120.45, 26.4, 120.53] // Dongyin
];

/** How far from the water the land may be, in meters, and how far from the bank one stands */
const MaxReach = 800;
const BankMargin = 3;
/** Around the landing the water has to be known: farther than WalkCollision.findOutdoors looks */
const KnownReach = 100;

export const LandingErrors = {
	abroad: '那裡沒有地圖，我們只有台灣和日本富士山一帶',
	sea: '那裡是水上或沒有地圖，附近找不到能站的地方',
	offline: '地圖現在連不上，等一下再試'
};

export interface Landing {
	/** World units, as MathUtils.degrees2meters */
	x: number;
	z: number;
	isWater: (x: number, z: number) => boolean;
}

export function isInTaiwan(lat: number, lon: number): boolean {
	return Regions.some(([south, west, north, east]) => lat >= south && lat <= north && lon >= west && lon <= east);
}

/** The water of a tile, with the tile as 1 x 1. Null where the map has nothing at all: nobody can stand there */
async function readWater(x: number, y: number): Promise<TilePoint[][][] | null> {
	const data = await fetchVectorTile(x, y, Zoom);

	if (!data) {
		return null;
	}

	return getMapmoor().readVectorTileLayers(data).layers.flatMap(({name, keys, values, features, extent}: any) => {
		const key = keys.indexOf('type');
		const isWater = (tags: number[]): boolean => name === 'water' ||
			tags.some((tag, i) => i % 2 === 0 && tag === key && values[tags[i + 1]].string_value === 'water');

		return features
			.filter(({type, tags}: any) => type === PolygonType && isWater(tags))
			.map(({geometry}: any) => getMapmoor().convertCommandsToPolygon(geometry, extent, 1));
	});
}

/** The nearest dry point to the coordinates, or one of LandingErrors */
export default async function findLanding(lat: number, lon: number): Promise<Landing | string> {
	if (!isInTaiwan(lat, lon) && !isInFuji(lat, lon)) {
		return LandingErrors.abroad;
	}

	if (!await getOwnMapInfo()) {
		return LandingErrors.offline;
	}

	const tiles: Map<string, TilePoint[][][] | null> = new Map();
	const load = async (x: number, z: number): Promise<void> => {
		const {x: tx, y: ty} = MathUtils.meters2tile(x, z, Zoom);
		const key = `${Math.floor(tx)}/${Math.floor(ty)}`;

		if (!tiles.has(key)) {
			tiles.set(key, await readWater(Math.floor(tx), Math.floor(ty)));
		}
	};
	const isWater = (x: number, z: number): boolean => {
		const {x: tx, y: ty} = MathUtils.meters2tile(x, z, Zoom);
		const water = tiles.get(`${Math.floor(tx)}/${Math.floor(ty)}`);
		const [east, south] = [tx - Math.floor(tx), ty - Math.floor(ty)];

		// rings that are holes turn it around once more
		return !water || water.some(rings => rings.reduce((inside, ring) => inside !== isInsidePolygon(east, south, ring), false));
	};

	const center = MathUtils.degrees2meters(lat, lon);
	const scale = MathUtils.getMercatorScaleFactor(lat);

	for (let reach = 0; reach <= MaxReach; reach += reach < 50 ? 5 : 20) {
		const count = Math.max(1, Math.ceil(reach * 2 * Math.PI / (reach < 50 ? 5 : 20)));

		for (let i = 0; i < count; i++) {
			const angle = i / count * 2 * Math.PI;
			const [x, z] = [center.x + Math.cos(angle) * reach * scale, center.y + Math.sin(angle) * reach * scale];
			const around = (by: number): [number, number][] =>
				[[0, 0], [by, by], [by, -by], [-by, by], [-by, -by]].map(([dx, dz]) => [x + dx * scale, z + dz * scale]);

			for (const point of around(BankMargin)) {
				await load(...point);
			}

			if (!around(BankMargin).some(point => isWater(...point))) {
				await Promise.all(around(KnownReach).map(point => load(...point)));

				return {x, z, isWater};
			}
		}
	}

	return LandingErrors.sea;
}
