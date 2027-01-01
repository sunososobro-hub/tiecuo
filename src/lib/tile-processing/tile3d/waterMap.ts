import getMapmoor from "~/lib/mapmoor";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";

/**
 * Where water is seen on a tile (#699), one bit per cell, for everything that moves on the ground: see `lib/game/water.ts`.
 * mapmoor draws and reads it (src/tile3d/shore/waterMap.ts there)
 * @param isBelowWall where the water is deep right from its edge, at a quay (#780). Comes as a second map behind the first
 * @returns null where there is no water
 */
export default function getWaterMap(
	projected: Pick<Tile3DProjectedGeometry, 'zIndex' | 'positionBuffer' | 'normalBuffer' | 'uvBuffer' | 'textureIdBuffer'>[],
	isBelowWall: (x: number, z: number) => boolean = null
): Uint8Array | null {
	return getMapmoor().getWaterMap({projected, isBelowWall, materialNumbers: ShoreNumbers});
}

/** Whether water is seen at a place of the tile, in its coordinates (x north, z east) */
export const readWaterMap = (map: Uint8Array, x: number, z: number): boolean => getMapmoor().readWaterMap(map, x, z);

/** Whether that water lies below a wall, so that nobody can wade there */
export const readWallWater = (map: Uint8Array, x: number, z: number): boolean => getMapmoor().readWallWater(map, x, z);
