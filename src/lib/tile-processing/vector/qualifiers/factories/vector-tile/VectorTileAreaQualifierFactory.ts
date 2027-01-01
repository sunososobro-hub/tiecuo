import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import getMapmoor from "~/lib/mapmoor";

export default class VectorTileAreaQualifierFactory {
	public fromTags(tags: VectorTile.FeatureTags): any[] {
		return getMapmoor().getAreaQualifiers(tags);
	}
}
