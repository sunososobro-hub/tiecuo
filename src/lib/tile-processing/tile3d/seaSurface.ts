import type Coast from "~/lib/earthworks/coast";
import getMapmoor from "~/lib/mapmoor";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";

/**
 * Whatever lies on the ground has y = 0 and takes its height from there. The sea has a height of its own (#780): this
 * much is added to it, so that the shader can tell the one from the other. The same number in mapmoor: shoreNumbers.test.ts
 */
export const SeaLevelFlag = 10000;

type Sheet = Pick<Tile3DProjectedGeometry, 'positionBuffer' | 'normalBuffer' | 'uvBuffer' | 'textureIdBuffer'>;

/** Lets the water of the sea lie level instead of on the ground. Rivers and ponds stay as they are */
export default function levelSea(projected: Sheet[], coast: Coast): void {
	getMapmoor().levelSea({projected, coast, materialNumbers: ShoreNumbers});
}

/** The water goes on behind the walls of quays. After `getWaterMap`, which goes by the same distance */
export function reachWalls(projected: Omit<Sheet, 'normalBuffer'>[], coast: Coast): void {
	getMapmoor().extendSeaToWalls({projected, coast, materialNumbers: ShoreNumbers});
}
