import {VectorPolylineDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import getMapmoor from "~/lib/mapmoor";

/** The table of highway classes and surfaces is in mapmoor (src/materials.ts there) */
export default function getPathParams(tags: VectorTile.FeatureTags): {
	type: VectorPolylineDescriptor['pathType'];
	material: VectorPolylineDescriptor['pathMaterial'];
	defaultLanes: number;
	defaultOnewayLanes?: number;
	defaultWidth?: number;
	defaultIsMarked: boolean;
} {
	return getMapmoor().getPathParams(tags);
}
