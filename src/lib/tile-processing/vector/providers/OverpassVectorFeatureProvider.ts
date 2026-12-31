import VectorFeatureProvider from "~/lib/tile-processing/vector/providers/VectorFeatureProvider";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {whenMapmoor} from "~/lib/mapmoor";

export default class OverpassVectorFeatureProvider extends VectorFeatureProvider {
	public constructor(private readonly url: string) {
		super();
	}

	public async getCollection(tile: {x: number; y: number; zoom: number}): Promise<VectorFeatureCollection> {
		const reader = (await whenMapmoor()).createOverpassReader(this.url);

		return <VectorFeatureCollection><unknown>await reader.getCollection(tile);
	}
}
