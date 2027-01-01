import Config from "~/app/Config";
import {isIslandShown, Island} from "~/lib/scenery/island";
import {LandFiles, pickLands, readLands} from "~/lib/scenery/town";
import {whenMapmoor} from "~/lib/mapmoor";
import type {ExtraLand} from "../../../mapmoor/terrain";

// The heights of the island of the scenery mode (#1031), from its own file: extra land of mapmoor. In every other mode
// nothing here is loaded

let land: ExtraLand = null;
/** The ground of its town and of the trail up its mountain, finer than the rest (#1194) */
let town: ReturnType<typeof readLands> = null;
let townFiles: ArrayBuffer[] = null;

async function getLand(): Promise<ExtraLand> {
	const mapmoor = await whenMapmoor();

	land ??= mapmoor.createExtraLand({
		...Island, heightUrl: `${Config.OwnMapEndpoint}/${Config.IslandHeightFile}`, cacheName: 'tiecuo-map'
	});

	return land;
}

/** A tile of heights with the island in it, where it is shown */
export async function addIsland(heights: Float32Array, x: number, y: number, zoom: number): Promise<Float32Array> {
	return isIslandShown() ? (await getLand()).addTo(heights, x, y, zoom) : heights;
}

/** Before a tile of the map is built there. Asked again by the next tile when it did not come */
export async function loadIslandLand(): Promise<void> {
	await Promise.all([getLand().then(one => one.loadFine()), loadTown()]);
}

/** For the worker that makes this tile: it cuts the ground finer than it can ask for here */
export const getTownLand = (x: number, y: number): (ArrayBuffer | null)[] | undefined => townFiles && pickLands(townFiles, x, y);

let townLoading: Promise<void> = null;

/** Without it the land there is a plain slope. Asked again by the next tile when it did not come */
function loadTown(): Promise<void> {
	townLoading ??= Promise.all(LandFiles.map(async name => {
		const response = await fetch(`./reserved/town/${name}`);

		if (!response.ok) {
			throw new Error(String(response.status));
		}

		return response.arrayBuffer();
	}))
		.then(files => {
			town = readLands(files);
			townFiles = files;
		})
		.catch(e => {
			console.error('No land of the town', e);
			townLoading = null;
		});

	return townLoading;
}

/** Null where it is not loaded or there is no island. Mercator meters in, meters out */
export const getIslandLand = (x: number, z: number): number | null => {
	const height = land?.getLand(x, z) ?? null;

	// NaN where there is no island stays NaN
	return height === null ? null : town?.(x, z) ?? height;
};
/** The same with the floor of the sea, below 0 */
export const getIslandFloor = (x: number, z: number): number | null => land?.getFloor(x, z) ?? null;
