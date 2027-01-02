import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {MapmoorApi, whenMapmoor} from "~/lib/mapmoor";
import {hasIslandMap} from "~/lib/scenery/island";

/** Our map tiles, read by mapmoor. May be asked before the map code has come */
export interface VectorReader {
	getCollection(tile: {x: number; y: number; zoom: number}): Promise<VectorFeatureCollection>;
	/** Only the features whose `type` is one of these: much less work than the whole tile */
	getFeaturesOfTypes(x: number, y: number, zoom: number, types: string[]): Promise<VectorFeatureCollection>;
}

let filledWoods = false;
let forestTypes = false;
let kerbPaint = false;

/** Whether the woods the map itself does not have are read as well (mapmoor#121, `woods` of config.json) */
export function setFilledWoods(isOn: boolean): void {
	filledWoods = isOn;
}

/** Whether the tiles also say what kind of wood grows where (mapmoor#141, `woods` of config.json) */
export function setForestTypes(isOn: boolean): void {
	forestTypes = isOn;
}

/** Whether the tiles also give the red and yellow lines a city has mapped (mapmoor#175, `kerbPaint` of config.json) */
export function setKerbPaint(isOn: boolean): void {
	kerbPaint = isOn;
}

let mapTags: {landUses: boolean; retainingWalls: boolean} | null = null;

/** Which of the layers that have to be asked for are read (mapmoor#162, `mapTags` of config.json) */
export function setMapTagLayers(layers: typeof mapTags): void {
	mapTags = layers;
}

const read = async (): Promise<ReturnType<MapmoorApi['createVectorTileReader']>> => {
	// A copy of the map code from before one of them was added takes no notice of it
	const extras = (['landUses', 'retainingWalls'] as const).filter(name => mapTags?.[name]);
	const options = {filledWoods, forestTypes, kerbPaint, extras};

	return (await whenMapmoor()).createVectorTileReader(fetchVectorTile, options);
};

/**
 * The island has a harbor and paths of its own (#1194, `lib/scenery/town.ts`): the plain quay of its map would stick out of that, and its
 * one straight path runs through the yard of the temple and across the trail up the mountain
 */
function dropPlain(collection: VectorFeatureCollection, {x, y, zoom}: {x: number; y: number; zoom: number}): VectorFeatureCollection {
	if (hasIslandMap(x, y, zoom)) {
		collection.areas = collection.areas.filter(({descriptor}) => !descriptor.type.startsWith('harbour'));
		collection.polylines = collection.polylines.filter(({descriptor}) => descriptor.pathType !== 'footway');
	}

	return collection;
}

const vectorReader: VectorReader = {
	getCollection: async tile => dropPlain(<VectorFeatureCollection><unknown>await (await read()).getCollection(tile), tile),
	getFeaturesOfTypes: async (x, y, zoom, types) =>
		dropPlain(<VectorFeatureCollection><unknown>await (await read()).getFeaturesOfTypes(x, y, zoom, types), {x, y, zoom})
};

export default vectorReader;
