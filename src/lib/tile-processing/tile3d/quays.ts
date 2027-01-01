import getMapmoor from "~/lib/mapmoor";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

/** The ground of harbours (#655, #1018). The rules are mapmoor's (src/tile3d/shore/quays.ts there) */
export default function layQuays(map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>, scale: number): VectorArea[] {
	return getMapmoor().layQuays({map, scale}) as VectorArea[];
}
