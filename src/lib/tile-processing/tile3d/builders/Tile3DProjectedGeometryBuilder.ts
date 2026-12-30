import Vec2 from "~/lib/math/Vec2";
import Tile3DProjectedGeometry, {FarGeometry} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DMultipolygon from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import Tile3DRing, {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import SurfaceBuilder, {SurfaceBuilderOrientation} from "~/lib/tile-processing/tile3d/builders/SurfaceBuilder";
import RoadBuilder, {RoadSide} from "~/lib/tile-processing/tile3d/builders/RoadBuilder";
import {projectGeometryOnTerrain, projectLineOnTerrain} from "~/lib/tile-processing/tile3d/builders/utils";
import FenceBuilder from "~/lib/tile-processing/tile3d/builders/FenceBuilder";
import Tile3DTerrainMaskGeometry from "~/lib/tile-processing/tile3d/features/Tile3DTerrainMaskGeometry";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {appendArrayInPlace} from "~/lib/tile-processing/utils";

/** Added to the texture of an area in its fringe, see addFringe and projected.frag */
const FringeTextureFlag = 128;

const SoftGrounds: number[] = [
	ProjectedTextures.Water, ProjectedTextures.Shore, ProjectedTextures.ManicuredGrass, ProjectedTextures.Rock,
	ProjectedTextures.Sand, ProjectedTextures.Garden, ProjectedTextures.Soil, ProjectedTextures.Grass,
	ProjectedTextures.ForestFloor, ProjectedTextures.Farmland0, ProjectedTextures.Farmland1, ProjectedTextures.Farmland2
];

/** Plants, soil and water end where a road is cut into the land; what is paved goes on */
const isWater = (textureId: number): boolean => textureId === ProjectedTextures.Water || textureId === ProjectedTextures.Shore;

const isSoftGround = (textureId: number): boolean =>
	SoftGrounds.includes(textureId) || SoftGrounds.includes(textureId - FringeTextureFlag);

interface GeometryArrays {
	position: number[];
	uv: number[];
	normal: number[];
	textureId: number[];
}

export default class Tile3DProjectedGeometryBuilder {
	private readonly arrays: GeometryArrays = {position: [], uv: [], normal: [], textureId: []};
	/** As it looks in the distance, see `FarGeometry`. Null as long as that is the same */
	private far: GeometryArrays = null;
	private readonly terrainMaskPositions: number[] = [];
	private readonly boundingBox: AABB3D = new AABB3D();
	private readonly multipolygon: Tile3DMultipolygon = new Tile3DMultipolygon();
	private zIndex: number = 0;

	public constructor(multipolygon?: Tile3DMultipolygon) {
		if (multipolygon) {
			this.multipolygon = multipolygon;
		}
	}

	public addRing(type: Tile3DRingType, nodes: Vec2[]): void {
		const ring = new Tile3DRing(type, nodes);
		this.multipolygon.addRing(ring);
	}

	public setZIndex(value: number): void {
		this.zIndex = value;
	}

	public addPolygon(
		{
			textureId,
			height,
			uvScale = 1,
			isOriented = false,
			stretch = false,
			orientation = SurfaceBuilderOrientation.Along,
			addUsageMask,
			isPlanted = false
		}: {
			height: number;
			textureId: number;
			uvScale?: number;
			isOriented?: boolean;
			stretch?: boolean;
			orientation?: SurfaceBuilderOrientation;
			addUsageMask?: boolean;
			/** Grass that somebody put on the road itself: it does not end where the ground is made */
			isPlanted?: boolean;
		}
	): void {
		const surface = SurfaceBuilder.build({
			multipolygon: this.multipolygon,
			isOriented: isOriented,
			orientation: orientation,
			stretch: stretch,
			uvScale: uvScale
		});

		this.projectAndAddGeometry({
			position: surface.position,
			uv: surface.uv,
			textureId: textureId,
			height: height,
			isSoft: !isPlanted && isSoftGround(textureId)
		});

		if (addUsageMask) {
			this.addMaskGeometry(surface.position);
		}
	}

	/**
	 * A strip along every ring, half inside and half outside, that projected.frag draws in ragged patches: the area
	 * then does not end in a straight line. textureId: the picture of the area. No usage mask: it is not built-up land
	 */
	public addFringe({width, textureId}: {width: number; textureId: number}): void {
		for (const ring of this.multipolygon.rings) {
			const road = RoadBuilder.build({
				vertices: ring.nodes,
				width,
				// U runs across the strip, 0 to 1
				uvFollowRoad: true,
				uvMinX: 0,
				uvMaxX: 1
			});

			this.projectAndAddGeometry({
				position: road.position,
				uv: road.uv,
				textureId: textureId + FringeTextureFlag,
				height: 0
			});
		}
	}

	public addPath(
		{
			vertexAdjacentToStart = null,
			vertexAdjacentToEnd = null,
			width,
			uvFollowRoad,
			uvScale = 1,
			uvScaleY = 1,
			side = RoadSide.Both,
			uvMinX = 0,
			uvMaxX = 1,
			height = 0,
			textureId
		}: {
			vertexAdjacentToStart?: Vec2;
			vertexAdjacentToEnd?: Vec2;
			width: number;
			uvFollowRoad: boolean;
			uvScale?: number;
			uvScaleY?: number;
			side?: RoadSide;
			uvMinX?: number;
			uvMaxX?: number;
			height?: number;
			textureId: number;
		}
	): void {
		const road = RoadBuilder.build({
			vertices: this.multipolygon.rings[0].nodes,
			vertexAdjacentToStart,
			vertexAdjacentToEnd,
			width,
			uvFollowRoad,
			uvScale,
			uvScaleY,
			side,
			uvMinX,
			uvMaxX
		});

		this.projectAndAddGeometry({
			position: road.position,
			uv: road.uv,
			textureId,
			height
		});

		this.addMaskGeometry(road.position);
	}

	public addFence(
		{
			minHeight,
			height,
			width,
			textureId
		}: {
			minHeight: number;
			height: number;
			width: number;
			textureId: number;
		}
	): void {
		const ring = this.multipolygon.rings[0];

		this.addFenceAlong(ring.nodes, {
			minHeight: minHeight,
			height: height,
			uvWidth: width,
			uvHeight: 1
		}, textureId);
	}

	private addFenceAlong(
		nodes: Vec2[],
		size: {minHeight: number; height: number; uvWidth: number; uvHeight: number},
		textureId: number
	): void {
		const build = (isFar: boolean): Pick<GeometryArrays, 'position' | 'normal' | 'uv'>[] =>
			projectLineOnTerrain(nodes, isFar).map(({vertices, startProgress}) =>
				FenceBuilder.build({vertices, ...size, uvHorizontalOffset: startProgress})
			);
		const count = (fences: {position: number[]}[]): number => fences.reduce((sum, {position}) => sum + position.length, 0);
		const near = build(false);
		const far = build(true);

		if (count(far) !== count(near)) {
			this.startFar();
		}

		for (const {position, normal, uv} of near) {
			appendVertices(this.arrays, position, normal, uv, textureId);
			this.addVerticesToBoundingBox(position);
		}

		if (this.far) {
			for (const {position, normal, uv} of far) {
				appendVertices(this.far, position, normal, uv, textureId);
			}
		}
	}

	public addExtrudedPath(
		{
			width,
			height,
			textureId,
			textureScaleX,
			textureScaleY
		}: {
			width: number;
			height: number;
			textureId: number;
			textureScaleX: number;
			textureScaleY: number;
		}
	): void {
		const road = RoadBuilder.build({
			vertices: this.multipolygon.rings[0].nodes,
			width: width,
			uvFollowRoad: true,
			uvScaleY: textureScaleY,
			uvMinX: 0,
			uvMaxX: width / textureScaleX
		});

		this.projectAndAddGeometry({
			position: road.position,
			uv: road.uv,
			textureId: textureId,
			height: height
		});

		this.addFenceAlong(road.border, {
			minHeight: 0,
			height: height,
			uvWidth: textureScaleX,
			uvHeight: height / textureScaleY
		}, textureId);
	}

	private projectAndAddGeometry(
		{
			position,
			uv,
			textureId,
			height = 0,
			isSoft = isSoftGround(textureId)
		}: {
			position: number[];
			uv: number[];
			textureId: number;
			height?: number;
			isSoft?: boolean;
		}
	): void {
		const projected = projectGeometryOnTerrain({position, uv, height, isSoft, isWater: isWater(textureId)});

		if (projected.far) {
			this.startFar();
		}

		// x: how much of the ground is made here (earthworksCutter); what grows on the land ends there
		appendVertices(this.arrays, projected.position, projected.share.flatMap(share => [share, 1, 0]), projected.uv, textureId);
		this.addVerticesToBoundingBox(projected.position);

		if (this.far) {
			const {position: farPosition, uv: farUV} = projected.far ?? projected;

			appendVertices(this.far, farPosition, new Array(farPosition.length / 3).fill([0, 1, 0]).flat(), farUV, textureId);
		}
	}

	/** From here on the distance is another picture; up to here it was the same */
	private startFar(): void {
		const {position, uv, normal, textureId} = this.arrays;

		this.far ??= {position: [...position], uv: [...uv], normal: [...normal], textureId: [...textureId]};
	}

	private addMaskGeometry(position: number[]): void {
		for (let i = 0; i < position.length; i += 3) {
			this.terrainMaskPositions.push(position[i], position[i + 2]);
		}
	}

	private addVerticesToBoundingBox(vertices: number[]): void {
		const tempVec3 = new Vec3();

		for (let i = 0; i < vertices.length; i += 3) {
			tempVec3.set(vertices[i], vertices[i + 1], vertices[i + 2]);
			this.boundingBox.includePoint(tempVec3);
		}
	}

	public getGeometry(): Tile3DProjectedGeometry {
		return {
			type: 'projected',
			zIndex: this.zIndex,
			boundingBox: this.boundingBox,
			...toBuffers(this.arrays),
			...(this.far && {far: toBuffers(this.far)})
		};
	}

	public getTerrainMaskGeometry(): Tile3DTerrainMaskGeometry {
		return {
			type: 'mask',
			positionBuffer: new Float32Array(this.terrainMaskPositions)
		};
	}
}

function appendVertices({position, normal, uv, textureId}: GeometryArrays, newPosition: number[], newNormal: number[], newUV: number[], id: number): void {
	appendArrayInPlace(position, newPosition);
	appendArrayInPlace(normal, newNormal);
	appendArrayInPlace(uv, newUV);
	appendArrayInPlace(textureId, new Array(newPosition.length / 3).fill(id));
}

function toBuffers({position, normal, uv, textureId}: GeometryArrays): FarGeometry {
	return {
		positionBuffer: new Float32Array(position),
		normalBuffer: new Float32Array(normal),
		uvBuffer: new Float32Array(uv),
		textureIdBuffer: new Uint8Array(textureId)
	};
}
