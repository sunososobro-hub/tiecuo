import Config from "~/app/Config";
import {isFujiTile} from "~/lib/tile-processing/vector/providers/fuji";
import {hasIslandMap} from "~/lib/scenery/island";
import {whenMapmoor} from "~/lib/mapmoor";
import type {VectorTileSource} from "../../../../../mapmoor/vector";

// Our own maps in R2 (tools/map, #80). The reading is mapmoor's; which files there are is the game's

export interface OwnMapInfo {
	file: string;
	area: string;
	timestamp: string;
}

let source: Promise<VectorTileSource> = null;

function getSource(): Promise<VectorTileSource> {
	source ??= whenMapmoor().then(mapmoor => mapmoor.createVectorTileSource({
		endpoint: Config.OwnMapEndpoint,
		// the store the players already have: another name would download every tile again
		cacheName: 'tiecuo-map',
		smallMapFile: (x, y, zoom): string | null => {
			if (isFujiTile(x, y, zoom)) {
				return Config.FujiMapFile;
			}

			return hasIslandMap(x, y, zoom) ? Config.IslandMapFile : null;
		}
	}));

	return source;
}

export async function getOwnMapInfo(): Promise<OwnMapInfo> {
	return (await getSource()).getOwnMapInfo();
}

/** Null when our maps have no such tile or can't be reached: outside Taiwan and Fuji (#668) is blank */
export default async function fetchVectorTile(x: number, y: number, zoom: number): Promise<ArrayBuffer> {
	return (await getSource()).fetchVectorTile(x, y, zoom);
}
