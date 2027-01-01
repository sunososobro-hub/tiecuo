import getMapmoor from "~/lib/mapmoor";
import type Earthworks from "~/lib/earthworks/Earthworks";
import {useEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import WaterFlow from "~/lib/tile-processing/tile3d/flow";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

// Ditches with a depth (#1156). mapmoor digs them (`digDitches`, src/tile3d/shore/ditches.ts there); here they are only put into the tile,
// beside the flat strips of `DitchHandler`, which stay for the distance

/** Meters from the land to the bed */
export const TrenchDepth = 0.75;
/** `getShoreMarks` of mapmoor: the V of the water in a trench, and of its concrete, which is less by a quarter of its depth. The shaders are made before the map code comes: trenches.test.ts */
export const TrenchFlag = 3;
export const TrenchMark = -64;

export default function digTrenches(
	collection: Tile3DFeatureCollection, ditches: VectorPolyline[], others: VectorPolyline[], flow: WaterFlow, earthworks: Earthworks, scale: number
): void {
	if (ditches.length === 0) {
		return;
	}

	const {digDitches} = getMapmoor();
	const {ground, concrete, opening, cutGround} = useEarthworks(earthworks, () => digDitches({
		lines: <Parameters<typeof digDitches>[0]['lines']>ditches, others: <Parameters<typeof digDitches>[0]['lines']>others, flow, scale, sizes: {depth: TrenchDepth},
		materialNumbers: ShoreNumbers
	}));

	if (!concrete) {
		return;
	}

	collection.projected = cutGround(collection.projected);
	collection.projected.push(...ground.map(toBox));
	collection.hugging.push(toBox(concrete));
	collection.trenches = opening;
}
