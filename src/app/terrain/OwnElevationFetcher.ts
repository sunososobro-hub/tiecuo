import TerrariumElevationFetcher from "~/app/terrain/TerrariumElevationFetcher";
import {whenMapmoor} from "~/lib/mapmoor";
import type {FetchHeights} from "../../../mapmoor/terrain";

export type {FetchHeights} from "../../../mapmoor/terrain";

// Heights of Taiwan from the government's 20 m DTM, cut by tools/dem/build.py of mapmoor and kept in our R2.
// Where it has no data (sea, small islands, restricted mountains, anywhere else in the world) Terrain Tiles fill in.
// The reading is mapmoor's
export default class OwnElevationFetcher {
	private source: Promise<{fetchHeights: FetchHeights}> = null;

	/**
	 * @param url of the file with our own heights
	 * @param addOwn puts what the game has of its own into a tile that came
	 */
	public constructor(private readonly url: string, private readonly addOwn: FetchOwn) {
	}

	/** May be asked before the map code has come */
	public readonly fetch: FetchHeights = async (x, y, zoom) => {
		this.source ??= whenMapmoor().then(mapmoor => mapmoor.createHeightSource({
			url: this.url,
			fallback: TerrariumElevationFetcher.fetch,
			addOwn: this.addOwn,
			// the store the players already have: another name would download every tile again
			cacheName: 'tiecuo-map',
			// The land where the map has it (#1577); `?oldheights=1` is as it was before, to compare
			alignToMap: !new URLSearchParams(location.search).has('oldheights')
		}));

		return (await this.source).fetchHeights(x, y, zoom);
	};
}

type FetchOwn = (heights: Float32Array, x: number, y: number, zoom: number) => Promise<Float32Array>;
