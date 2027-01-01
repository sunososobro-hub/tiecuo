import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {FeatureProvider} from "~/lib/tile-processing/types";
import {whenMapmoor} from "~/lib/mapmoor";

export default class MapboxVectorFeatureProvider implements FeatureProvider<VectorFeatureCollection> {
	public constructor(private readonly endpointTemplate: string) {}

	public async getCollection(tile: {x: number; y: number; zoom: number}): Promise<VectorFeatureCollection> {
		const reader = (await whenMapmoor()).createMapboxReader(this.endpointTemplate);

		return <VectorFeatureCollection><unknown>await reader.getCollection(tile);
	}
}
