import type {ShoreOnTile} from "../../../../mapmoor/shore";
import type Coast from "~/lib/earthworks/coast";
import getMapmoor from "~/lib/mapmoor";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

// What the map has of a shore (#780, #1081). The rules are mapmoor's (src/tile3d/shore/coastSource.ts there)
export type {BarrierOnTile, ShoreOnTile} from "../../../../mapmoor/shore";

/** Before `layQuays`, which takes the harbours out */
export const getShoreOnTile = (tile: Pick<VectorFeatureCollection, 'areas' | 'seaBarriers'>): ShoreOnTile => getMapmoor().getShoreOnTile(tile);
export const moveShore = (shore: ShoreOnTile, x: number, z: number): ShoreOnTile => getMapmoor().moveShore(shore, x, z);

/** @param around the same of the eight tiles around, moved to where they lie. getNatural: Mercator meters */
export default function getCoast(
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>, own: ShoreOnTile, around: ShoreOnTile[],
	getNatural: (x: number, z: number) => number, scale: number
): Coast | null {
	return getMapmoor().createTileCoast({map, own, around, getNatural, scale});
}
