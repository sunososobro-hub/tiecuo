import getMapmoor from "~/lib/mapmoor";
import type Earthworks from "~/lib/earthworks/Earthworks";
import {useEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import WaterFlow from "~/lib/tile-processing/tile3d/flow";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

// Ditches with a depth (#1156). mapmoor digs them (`digDitches`, src/tile3d/shore/ditches.ts there); here they are only put into the tile,
// beside the flat strips of `DitchHandler`, which stay for the distance

/** Meters from the land to the bed */
export const TrenchDepth = 0.75;
/** `getShoreMarks` of mapmoor: the V of the water in a trench, and of its concrete, which is less by a quarter of its depth. The shaders are made before the map code comes: trenches.test.ts */
export const TrenchFlag = 3;
export const TrenchMark = -64;

type Box = {min: {x: number; y: number; z: number}; max: {x: number; y: number; z: number}};

const toBox = ({min, max}: Box): AABB3D => new AABB3D(new Vec3(min.x, min.y, min.z), new Vec3(max.x, max.y, max.z));

export default function digTrenches(
	collection: Tile3DFeatureCollection, ditches: VectorPolyline[], others: VectorPolyline[], flow: WaterFlow, earthworks: Earthworks, scale: number
): void {
	if (ditches.length === 0) {
		return;
	}

	const {digDitches} = getMapmoor();
	const {ground, concrete, opening, cutGround} = useEarthworks(earthworks, () => digDitches({
		lines: <Parameters<typeof digDitches>[0]['lines']>ditches, others: <Parameters<typeof digDitches>[0]['lines']>others, flow, scale, sizes: {depth: TrenchDepth},
		materialNumbers: {shore: ProjectedTextures.Shore, concrete: ProjectedTextures.Concrete}
	}));

	if (!concrete) {
		return;
	}

	collection.projected = cutGround(collection.projected);
	collection.projected.push(...ground.map(feature => ({...feature, boundingBox: toBox(feature.boundingBox)})));
	collection.hugging.push({...concrete, boundingBox: toBox(concrete.boundingBox)});
	collection.trenches = opening;
}
