import {VectorPolylineDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import getMapmoor from "~/lib/mapmoor";

/** The table of highway classes and surfaces is in mapmoor (src/materials.ts there) */
export default function getPathParamsFromTags(tags: Record<string, string>): {
	type: VectorPolylineDescriptor['pathType'];
	material: VectorPolylineDescriptor['pathMaterial'];
	defaultLanes: number;
	defaultWidth?: number;
	defaultIsMarked: boolean;
} {
	return getMapmoor().getPathParamsFromTags(tags);
}
