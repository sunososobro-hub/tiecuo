import Tile3DFeature from "~/lib/tile-processing/tile3d/features/Tile3DFeature";
import AABB3D from "~/lib/math/AABB3D";
import type {GroundSource} from "~/lib/tile-processing/tile3d/groundMaterials";

export const ZIndexMap = {
	Water: 0,
	/** Over the big triangles of a river, under what lies in it */
	River: 0.5,
	/** Under all the map draws on land */
	Quay: 0.7,
	Grass: 1,
	Sand: 2,
	Rock: 3,
	ManicuredGrass: 4,
	Garden: 5,
	Construction: 6,
	Farmland: 7,
	Waterway: 8,
	Shore: 8.5,
	Pitch: 9,
	ShrubberySoil: 10,
	Railway: 11,
	RailwayOverlay: 12,
	DirtRoadway: 13,
	SandRoadway: 14,
	RoadwayArea: 15,
	Footway: 16,
	WoodFootway: 17,
	AsphaltFootway: 17,
	FootwayArea: 18,
	Cycleway: 19,
	/** Below the streets they lead into: its lines go on across the mouth */
	AsphaltDriveway: 19.4,
	AsphaltLane: 19.7,
	AsphaltRoadway: 20,
	ConcreteRoadway: 21,
	WoodRoadway: 22,
	CobblestoneRoadway: 23,
	AsphaltArea: 24,
	ConcreteArea: 25,
	CobblestoneArea: 26,
	Runway: 27,
	Rail: 28,
	Helipad: 29,
	Drain: 30,
	RoadPaint: 31,
	/** The covers along the edge of a road: nothing is painted on them (mapmoor#153) */
	DrainCover: 32,
} as const satisfies Record<string, number>;

/**
 * The same ground for a tile in the distance (#948). Near the camera what lies on made ground is cut along squares of 2.4 m; beyond the fine
 * rings (`app/three/ringGrid`) the land itself has only squares of 38 m, and this is cut along those alone
 */
export interface FarGeometry {
	positionBuffer: Float32Array;
	normalBuffer: Float32Array;
	uvBuffer: Float32Array;
	textureIdBuffer: Uint8Array;
	flowBuffer?: Int8Array;
}

export default interface Tile3DProjectedGeometry extends Tile3DFeature {
	type: 'projected';
	zIndex: number;
	boundingBox: AABB3D;
	positionBuffer: Float32Array;
	normalBuffer: Float32Array;
	uvBuffer: Float32Array;
	textureIdBuffer: Uint8Array;
	/** Water only: four bytes a vertex, -127 to 127 for -1 to 1. x and z downstream, root of the slope, nothing (mapmoor's `createWaterFlow`) */
	flowBuffer?: Int8Array;
	/** Ground laid for a map object */
	ground?: GroundSource;
	/** Only where it differs */
	far?: FarGeometry;
}