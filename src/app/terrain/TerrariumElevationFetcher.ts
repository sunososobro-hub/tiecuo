import showTerrainNotice from "~/app/terrain/TerrainNotice";
import getMapmoor, {whenMapmoor} from "~/lib/mapmoor";
import type {FetchHeights} from "../../../mapmoor/terrain";

// Terrain Tiles (Mapzen) from the AWS open data bucket: no account or key, sources listed in
// https://github.com/tilezen/joerd/blob/master/docs/attribution.md (SRTM and ETOPO1 around Taiwan).
const Endpoint = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

/** Meters from the RGBA pixels of a tile; the sea floor comes as 0 */
export const decodeTerrarium = (pixels: Uint8ClampedArray): Float32Array => getMapmoor().decodeTerrarium(pixels);

let source: Promise<{fetchHeights: FetchHeights}> = null;

/** The reading is mapmoor's; where the tiles are and what the player is told is the game's */
export default class TerrariumElevationFetcher {
	public static async fetch(x: number, y: number, zoom: number): Promise<Float32Array> {
		source ??= whenMapmoor().then(mapmoor => mapmoor.createTerrariumSource({
			endpoint: Endpoint,
			onError: error => showTerrainNotice(`地形高度抓不到，有些地方先畫成平的（${error.message}）`)
		}));

		return (await source).fetchHeights(x, y, zoom);
	}
}
