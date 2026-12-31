import type {Box, FarGround} from "../../../../mapmoor/roads";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

/** The boxes of mapmoor are plain numbers, or null for a piece with nothing in it; those of the game can be joined */
export default <T extends FarGround & {boundingBox: Box | null}>(piece: T): Omit<T, 'boundingBox'> & {boundingBox: AABB3D} => ({
	...piece,
	boundingBox: piece.positionBuffer.length === 0 ? new AABB3D() : new AABB3D(
		new Vec3(piece.boundingBox.min.x, piece.boundingBox.min.y, piece.boundingBox.min.z),
		new Vec3(piece.boundingBox.max.x, piece.boundingBox.max.y, piece.boundingBox.max.z)
	)
});
