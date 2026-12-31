import {PMTiles} from 'pmtiles';
import KeptSource from "~/lib/tile-processing/vector/providers/KeptSource";
import TerrariumElevationFetcher from "~/app/terrain/TerrariumElevationFetcher";

// Heights of Taiwan from the government's 20 m DTM, cut by tools/dem/build.py and kept in our R2.
// Where it has no data (sea, small islands, restricted mountains, anywhere else in the world) Terrain Tiles fill in.
const Size = 512;
const Offset = 500;
const Steps = 4;
const Timeout = 15000;

/** Heights of a tile, 512 x 512 in meters */
export type FetchHeights = (x: number, y: number, zoom: number) => Promise<Float32Array>;

async function fetchOwn(archive: PMTiles, x: number, y: number, zoom: number): Promise<Float32Array> {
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
	private archive: PMTiles = null;

	/**
	 * @param url of the file with our own heights
	 * @param addOwn puts what the game has of its own into a tile that came
	 */
	public constructor(
		private readonly url: string,
		private readonly addOwn: (heights: Float32Array, x: number, y: number, zoom: number) => Promise<Float32Array>
	) {
	}

	public readonly fetch: FetchHeights = async (x, y, zoom) => this.addOwn(await this.fetchLand(x, y, zoom), x, y, zoom);

	private async fetchLand(x: number, y: number, zoom: number): Promise<Float32Array> {
		this.archive ??= new PMTiles(new KeptSource(this.url));

		const own = await fetchOwn(this.archive, x, y, zoom).catch((error): Float32Array => {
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
