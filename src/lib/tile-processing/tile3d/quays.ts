import getMapmoor from "~/lib/mapmoor";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

/**
 * The ground of harbours (#655, #1018). The rules are mapmoor's (src/tile3d/shore/quays.ts there). The top of a breakwater is the same
 * concrete as the quay behind its wall, unless its surface tag says otherwise (mapmoor#87)
 */
export default function layQuays(map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>, scale: number): VectorArea[] {
	return getMapmoor().layQuays({map, scale, breakwater: 'quay'}) as VectorArea[];
}
