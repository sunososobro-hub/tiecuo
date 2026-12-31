import {PMTiles} from 'pmtiles';
import KeptSource from "~/lib/tile-processing/vector/providers/KeptSource";
import Config from "~/app/Config";
import {addIsland} from "~/app/terrain/islandLand";
import TerrariumElevationFetcher from "~/app/terrain/TerrariumElevationFetcher";

// Heights of Taiwan from the government's 20 m DTM, cut by tools/dem/build.py and kept in our R2.
// Where it has no data (sea, small islands, restricted mountains, anywhere else in the world) Terrain Tiles fill in.
const Size = 512;
const Offset = 500;
const Steps = 4;
const Timeout = 15000;

let archive: PMTiles = null;

async function fetchOwn(x: number, y: number, zoom: number): Promise<Float32Array> {
	archive ??= new PMTiles(new KeptSource(`${Config.OwnMapEndpoint}/${Config.OwnHeightFile}`));

	const tile = await Promise.race([
		archive.getZxy(zoom, x, y),
		new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), Timeout))
	]);

	if (!tile) {
		return null;
	}

	const rows = new Uint16Array(tile.data);
	const heights = new Float32Array(Size * Size);

	for (let row = 0; row < Size; row++) {
		let value = 0;

		for (let i = row * Size; i < (row + 1) * Size; i++) {
			value = (value + rows[i]) & 0xffff;
			heights[i] = value === 0 ? NaN : value / Steps - Offset;
		}
	}

	return heights;
}

export default class OwnElevationFetcher {
	public static async fetch(x: number, y: number, zoom: number): Promise<Float32Array> {
		return addIsland(await OwnElevationFetcher.fetchLand(x, y, zoom), x, y, zoom);
	}

	private static async fetchLand(x: number, y: number, zoom: number): Promise<Float32Array> {
		const own = await fetchOwn(x, y, zoom).catch((error): Float32Array => {
			console.warn('Our own heights are not available, using Terrain Tiles', error);
			return null;
		});

		if (own && !own.some(Number.isNaN)) {
			return own;
		}

		const other = await TerrariumElevationFetcher.fetch(x, y, zoom);

		if (!own) {
			return other;
		}

		return own.map((height, i) => Number.isNaN(height) ? other[i] : height);
	}
}
