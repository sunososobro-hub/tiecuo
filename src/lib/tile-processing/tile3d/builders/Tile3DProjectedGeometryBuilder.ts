import type {Box, FarGround, GroundBuilder, GroundPiece} from "../../../../../mapmoor/roads";
import getMapmoor from "~/lib/mapmoor";
import AABB3D from "~/lib/math/AABB3D";
import Vec2 from "~/lib/math/Vec2";
import Vec3 from "~/lib/math/Vec3";
import Tile3DMultipolygon from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import Tile3DRing, {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import {getMaterialName, MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";

/** Which way the picture of an oriented area lies in the box around it */
export enum SurfaceBuilderOrientation {
	Along,
	Across
}

/** The boxes of mapmoor are plain numbers; those of the game can be joined */
export const toBox = <T extends FarGround & {boundingBox: Box}>(piece: T): T & {boundingBox: AABB3D} => ({
	...piece,
	boundingBox: piece.positionBuffer.length === 0 ? new AABB3D() : new AABB3D(
		new Vec3(piece.boundingBox.min.x, piece.boundingBox.min.y, piece.boundingBox.min.z),
		new Vec3(piece.boundingBox.max.x, piece.boundingBox.max.y, piece.boundingBox.max.z)
	)
});

/** Lays an area or a line on the ground, with the numbers of the game's pictures. The work is done in mapmoor (`createGroundBuilder`) */
export default class Tile3DProjectedGeometryBuilder {
	private builder: GroundBuilder = null;
	private zIndex: number = 0;

	public constructor(private readonly multipolygon: Tile3DMultipolygon = new Tile3DMultipolygon()) {
	}

	/** Before anything is added */
	public addRing(type: Tile3DRingType, nodes: Vec2[]): void {
		this.multipolygon.addRing(new Tile3DRing(type, nodes));
	}

	/** Before anything is added */
	public setZIndex(value: number): void {
		this.zIndex = value;
	}

	private getBuilder(isOriented: boolean = false): GroundBuilder {
		return this.builder ??= getMapmoor().createGroundBuilder({
			rings: this.multipolygon.rings.map(({type, nodes}) => ({
				isHole: type === Tile3DRingType.Inner, points: nodes.map(({x, y}): [number, number] => [x, y])
			})),
			materialNumbers: MaterialNumbers,
			zIndex: this.zIndex,
			ombb: isOriented ? this.multipolygon.getOMBB() : null
		});
	}

	public addPolygon({textureId, orientation = SurfaceBuilderOrientation.Along, ...params}: {
		height: number;
		textureId: number;
		uvScale?: number;
		isOriented?: boolean;
		stretch?: boolean;
		orientation?: SurfaceBuilderOrientation;
		addUsageMask?: boolean;
	}): void {
		this.getBuilder(params.isOriented).addPolygon({
			...params, material: getMaterialName(textureId), isAcross: orientation === SurfaceBuilderOrientation.Across
		});
	}

	/** A strip along every ring, half inside and half outside, to be drawn in ragged patches. textureId: that of the area */
	public addFringe({width, textureId}: {width: number; textureId: number}): void {
		this.getBuilder().addFringe({width, material: getMaterialName(textureId)});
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

	public getTerrainMaskGeometry(): Tile3DTerrainMaskGeometry {
		return this.getBuilder().getTerrainMaskGeometry();
	}
}
