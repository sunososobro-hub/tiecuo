import type {GroundPoint} from "../../../../../mapmoor/earthworks";
import type {Box, FarGround, GroundBuilder, GroundPiece} from "../../../../../mapmoor/roads";
import getMapmoor from "~/lib/mapmoor";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {getMaterialName, MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";

/** The boxes of mapmoor are plain numbers; those of the game can be joined */
export const toBox = <T extends FarGround & {boundingBox: Box}>(piece: T): T & {boundingBox: AABB3D} => ({
	...piece,
	boundingBox: piece.positionBuffer.length === 0 ? new AABB3D() : new AABB3D(
		new Vec3(piece.boundingBox.min.x, piece.boundingBox.min.y, piece.boundingBox.min.z),
		new Vec3(piece.boundingBox.max.x, piece.boundingBox.max.y, piece.boundingBox.max.z)
	)
});

/** Lays a line on the ground, with the numbers of the game's pictures. The work is done in mapmoor (`createGroundBuilder`) */
export default class Tile3DProjectedGeometryBuilder {
	private builder: GroundBuilder = null;

	public constructor(private readonly points: GroundPoint[], private readonly zIndex: number) {
	}

	private getBuilder(): GroundBuilder {
		return this.builder ??= getMapmoor().createGroundBuilder({
			rings: [{points: this.points}], materialNumbers: MaterialNumbers, zIndex: this.zIndex
		});
	}

	public addPath({textureId, ...params}: {
		width: number;
		uvFollowRoad: boolean;
		uvScale?: number;
		uvScaleY?: number;
		/** Half of the strip, both when left out */
		side?: 'both' | 'left' | 'right';
		textureId: number;
	}): void {
		this.getBuilder().addPath({...params, material: getMaterialName(textureId)});
	}

	public getGeometry(): Tile3DProjectedGeometry {
		const geometry: GroundPiece = this.getBuilder().getGeometry();

		return toBox(geometry);
	}
}
