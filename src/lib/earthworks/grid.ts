import getMapmoor from "~/lib/mapmoor";

/**
 * The grids the ground is drawn on near the camera, all inside each other. The heights of the terrain have one number
 * every 38 m (a cell); where something was built into the land a cell is cut into finer squares, their diagonals as in
 * `app/three/ringGrid`. Lengths are Mercator meters, x to the north and z to the east as in a tile.
 *
 * The rules are mapmoor's. These numbers are asked for before it has come, so they are written here as well: `mapmoor.test.ts`
 * holds them, and those of `coast` and `Earthworks`, against its `getGroundGrid`
 */

/** Cells along one side of a tile */
export const TileCells = 16;
/** Meters */
export const CellSize = 40075016.68 / 2 ** 20;
/** Squares along one side of a cell, finest grid first */
export const LevelSquares: readonly number[] = [16, 8, 4];
export const LevelCount = LevelSquares.length;
/** Where the corners of a level start in a block, and how many there are in all */
export const LevelOffsets: readonly number[] = [0, 256, 320];
export const BlockCorners = 336;

/** Weights of the four corners of a square (0 0, 1 0, 0 1, 1 1) for a place in it, on the triangle it lies in */
export function getCornerWeights(squareX: number, squareZ: number, x: number, z: number): [number, number, number, number] {
	return getMapmoor().getCornerWeights(squareX, squareZ, x, z);
}
