import {VectorPolylineDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {highwayTable, materialTable} from "~/lib/tile-processing/vector/qualifiers/factories/pathTable";

export default function getPathParamsFromTags(tags: Record<string, string>): {
	type: VectorPolylineDescriptor['pathType'];
	material: VectorPolylineDescriptor['pathMaterial'];
	defaultLanes: number;
	defaultWidth?: number;
	defaultIsMarked: boolean;
} {
	const highwayParams = highwayTable[tags.highway];

	if (!highwayParams) {
		return null;
	}

	const material = materialTable[tags.surface] ?? highwayParams.defaultMaterial;

	return {
		type: highwayParams.type,
		material: material,
		defaultLanes: highwayParams.defaultLanes,
		defaultWidth: highwayParams.defaultWidth,
		defaultIsMarked: highwayParams.defaultIsMarked ?? true
	};
}