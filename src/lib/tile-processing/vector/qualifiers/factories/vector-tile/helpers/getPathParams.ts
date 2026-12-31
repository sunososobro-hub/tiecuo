import {VectorPolylineDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import {highwayTable, materialTable} from "~/lib/tile-processing/vector/qualifiers/factories/pathTable";

export default function getPathParams(tags: VectorTile.FeatureTags): {
	type: VectorPolylineDescriptor['pathType'];
	material: VectorPolylineDescriptor['pathMaterial'];
	defaultLanes: number;
	defaultOnewayLanes?: number;
	defaultWidth?: number;
	defaultIsMarked: boolean;
} {
	const highwayParams = highwayTable[<string>tags.pathType];

	if (!highwayParams) {
		return null;
	}

	const material = materialTable[<string>tags.surface] ?? highwayParams.defaultMaterial;

	return {
		type: highwayParams.type,
		material: material,
		defaultLanes: highwayParams.defaultLanes ?? 1,
		defaultOnewayLanes: highwayParams.defaultOnewayLanes,
		defaultWidth: highwayParams.vectorTileWidth ?? highwayParams.defaultWidth,
		defaultIsMarked: highwayParams.defaultIsMarked ?? true
	};
}