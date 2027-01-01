import type {CutCorner, CutTriangles, Earthworks} from "../../../../../mapmoor/mapmoor";
import getMapmoor from "~/lib/mapmoor";

// Where the land was changed (lib/earthworks) it is drawn on finer squares, and what lies on it has to be cut along the same ones.
// Mapmoor does that, and it alone keeps which tile is being built: all ground of a tile is made through it, whoever asks for it

/** Place in the tile and what the picture has there */
export type Corner = CutCorner;
export type CutGeometry = CutTriangles;

/** For the tile whose features are being built, right now and not across an `await` */
export const useEarthworks = <T>(earthworks: Earthworks, build: () => T): T => getMapmoor().useEarthworks(earthworks, build);

export const isCellChanged = (cellX: number, cellZ: number): boolean => getMapmoor().isCellChanged(cellX, cellZ);

/** The part of a triangle in one changed cell. isSoft: plants and water, which end where the ground is made */
export function cutInCell(
	corners: Corner[], cellX: number, cellZ: number, isSoft: boolean, out: CutGeometry, isWater: boolean = false
): void {
	getMapmoor().cutInCell(corners, cellX, cellZ, isSoft, out, isWater);
}
