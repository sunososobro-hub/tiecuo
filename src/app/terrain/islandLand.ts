import {PMTiles} from 'pmtiles';
import KeptSource from "~/lib/tile-processing/vector/providers/KeptSource";
import Config from "~/app/Config";
import IslandHeights, {overlay, unpack} from "~/lib/scenery/islandHeights";
import {isIslandShown, isOnIslandTile} from "~/lib/scenery/island";
import {levelForTemple} from "~/lib/scenery/temple";

// The heights of the island of the scenery mode (#1031), from its own file. In every other mode nothing here is loaded

const Timeout = 15000;

let archive: PMTiles = null;

async function getTile(zoom: number, x: number, y: number): Promise<ArrayBuffer | null> {
	archive ??= new PMTiles(new KeptSource(`${Config.OwnMapEndpoint}/${Config.IslandHeightFile}`));

	const tile = await Promise.race([
		archive.getZxy(zoom, x, y),
		new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), Timeout))
	]);

	return tile?.data ?? null;
}

/** A tile of heights with the island in it, where it is shown */
export async function addIsland(heights: Float32Array, x: number, y: number, zoom: number): Promise<Float32Array> {
	if (!isIslandShown() || !isOnIslandTile(x, y, zoom)) {
		return heights;
	}

	try {
		const tile = await getTile(zoom, x, y);

		return tile ? overlay(heights, unpack(tile)) : heights;
	} catch (e) {
		console.warn('The heights of the island are not available', e);
		return heights;
	}
}

let fine: IslandHeights = null;
let loading: Promise<void> = null;

/** Before a tile of the map is built there. Asked again by the next tile when it did not come */
export function loadIslandLand(): Promise<void> {
	loading ??= IslandHeights.load(getTile).then(heights => {
		fine = heights;
	}).catch(e => {
		console.warn('The fine heights of the island are not available', e);
		loading = null;
	});

	return loading;
}

/** Null where it is not loaded or there is no island. Mercator meters in, meters out */
export const getIslandLand = (x: number, z: number): number | null => {
	const height = fine?.getLand(x, z) ?? null;

	// NaN where there is no island stays NaN
	return height === null ? null : levelForTemple(x, z, height);
};
/** The same with the floor of the sea, below 0 */
export const getIslandFloor = (x: number, z: number): number | null => fine?.getFloor(x, z) ?? null;
