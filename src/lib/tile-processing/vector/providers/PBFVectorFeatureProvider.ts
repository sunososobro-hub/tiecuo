import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {FeatureProvider} from "~/lib/tile-processing/types";
import {TagTypesMap} from "~/lib/tile-processing/vector/providers/pbf/PBFTileDecoder";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {onMapmoor, whenMapmoor} from "~/lib/mapmoor";

/** The type of every tag our tiles carry, filled in when the map code is there */
export const PBFTagTypesMap: TagTypesMap = {};

// not a function, so not in MapmoorNeeds; it came with decodeVectorTileLayers, which is
onMapmoor(mapmoor => Object.assign(PBFTagTypesMap, (<{vectorTileTagTypes?: TagTypesMap}><unknown>mapmoor).vectorTileTagTypes));

export default class PBFVectorFeatureProvider implements FeatureProvider<VectorFeatureCollection> {
	public async getCollection(tile: {x: number; y: number; zoom: number}): Promise<VectorFeatureCollection> {
		const reader = (await whenMapmoor()).createVectorTileReader(fetchVectorTile);

		return <VectorFeatureCollection><unknown>await reader.getCollection(tile);
	}

	/** Only the features whose `type` is one of these: much less work than the whole tile */
	public async getFeaturesOfTypes(x: number, y: number, zoom: number, types: string[]): Promise<VectorFeatureCollection> {
		const reader = (await whenMapmoor()).createVectorTileReader(fetchVectorTile);

		return <VectorFeatureCollection><unknown>await reader.getFeaturesOfTypes(x, y, zoom, types);
	}
}
