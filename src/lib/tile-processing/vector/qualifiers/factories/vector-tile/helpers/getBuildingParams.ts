import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import getMapmoor from "~/lib/mapmoor";

export default function getBuildingParams(tags: VectorTile.FeatureTags): VectorAreaDescriptor {
	return <VectorAreaDescriptor><unknown>getMapmoor().getBuildingParams(tags);
}
