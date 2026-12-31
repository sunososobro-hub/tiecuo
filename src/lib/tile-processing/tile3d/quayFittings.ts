import type Coast from "~/lib/earthworks/coast";
import getMapmoor from "~/lib/mapmoor";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

/** Bollards and tyres along the quays (#915). The rules are mapmoor's (src/tile3d/shore/quayFittings.ts there), and the size of a tile */
export default function getQuayFittings(
	coast: Coast, _size: number, scale: number, getHeights: (positions: Float64Array) => Promise<Float64Array>, isClear?: (at: [number, number]) => boolean
): Promise<Tile3DInstance[]> {
	return getMapmoor().getQuayFittings({coast, getHeights, isClear, scale});
}
