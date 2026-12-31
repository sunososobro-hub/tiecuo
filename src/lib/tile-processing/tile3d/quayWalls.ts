import type Coast from "~/lib/earthworks/coast";
import getMapmoor from "~/lib/mapmoor";
import Tile3DHuggingGeometry from "~/lib/tile-processing/tile3d/features/Tile3DHuggingGeometry";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";

/** Added to the V of the top of a curb with a road beside it; materials.ts paints it. The same number: shoreNumbers.test.ts */
export const StripeMark = 64;

/** The wall of a quay (#780, #905). mapmoor builds it (src/tile3d/shore/quayWalls.ts there), and has the size of a tile */
export default function getQuayWalls(coast: Coast, _size: number, scale: number, roads: [number, number][][] = []): Tile3DHuggingGeometry | null {
	const walls = getMapmoor().getQuayWalls({coast, roads, scale, materialNumbers: ShoreNumbers});

	return walls && {...walls, boundingBox: toBox(walls.boundingBox)};
}
