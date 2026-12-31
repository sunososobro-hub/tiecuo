import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {MapmoorApi, whenMapmoor} from "~/lib/mapmoor";

/** Our map tiles, read by mapmoor. May be asked before the map code has come */
export interface VectorReader {
	getCollection(tile: {x: number; y: number; zoom: number}): Promise<VectorFeatureCollection>;
	/** Only the features whose `type` is one of these: much less work than the whole tile */
	getFeaturesOfTypes(x: number, y: number, zoom: number, types: string[]): Promise<VectorFeatureCollection>;
}

const read = async (): Promise<ReturnType<MapmoorApi['createVectorTileReader']>> => (await whenMapmoor()).createVectorTileReader(fetchVectorTile);

const vectorReader: VectorReader = {
	getCollection: async tile => <VectorFeatureCollection><unknown>await (await read()).getCollection(tile),
	getFeaturesOfTypes: async (x, y, zoom, types) =>
		<VectorFeatureCollection><unknown>await (await read()).getFeaturesOfTypes(x, y, zoom, types)
};

export default vectorReader;
