import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import type {MaterialName} from "../../../mapmoor/materials";

/**
 * What each picture of the ground shows, in the material codes of mapmoor (#1042, #1043): the other way round from
 * the table of `groundMaterials.ts`. A picture that is added must be listed here, or the types do not check.
 * The tiles carry no code of their own: one more number for each vertex would cost memory
 */
export interface PictureMaterial {
	/** Null: a thing and no material of the ground, as fences, rails and paint */
	material: MaterialName | null;
	/** `road`: what vehicles drive on, crossings and car parks too; the same material elsewhere is not one. `paint`: lies on another picture; `fixture`: is let into it */
	use?: 'road' | 'paint' | 'fixture';
}

const Pictures: Record<keyof typeof ProjectedTextures, PictureMaterial> = {
	Water: {material: 'water'},
	Pavement: {material: 'paving_stones'},
	Asphalt: {material: 'asphalt', use: 'road'},
	Cobblestone: {material: 'cobblestone'},
	FootballPitch: {material: 'pitch'},
	BasketballPitch: {material: 'pitch'},
	TennisCourt: {material: 'pitch'},
	ManicuredGrass: {material: 'manicured_grass'},
	Cycleway: {material: 'cycleway'},
	Railway: {material: null},
	Rock: {material: 'rock'},
	Sand: {material: 'sand'},
	Hedge: {material: null},
	WoodFence: {material: null},
	ConcreteFence: {material: null},
	AsphaltRoad: {material: 'asphalt', use: 'road'},
	AsphaltUnmarkedRoad: {material: 'asphalt', use: 'road'},
	ConcreteRoad: {material: 'concrete', use: 'road'},
	ConcreteUnmarkedRoad: {material: 'concrete', use: 'road'},
	ConcreteIntersection: {material: 'concrete', use: 'road'},
	WoodRoad: {material: 'wood', use: 'road'},
	Helipad: {material: 'helipad'},
	Garden: {material: 'garden'},
	Soil: {material: 'soil'},
	Grass: {material: 'grass'},
	ForestFloor: {material: 'forest_floor'},
	ChainLinkFence: {material: null},
	MetalFence: {material: null},
	StoneWall: {material: null},
	ConcreteWall: {material: null},
	Farmland0: {material: 'farmland'},
	Farmland1: {material: 'farmland'},
	Farmland2: {material: 'farmland'},
	Gravel: {material: 'gravel'},
	DirtRoad: {material: 'dirt', use: 'road'},
	SandRoad: {material: 'sand', use: 'road'},
	RailwayTop: {material: null},
	Rail: {material: null},
	GenericPitch: {material: 'pitch'},
	Concrete: {material: 'concrete'},
	QuayConcrete: {material: 'concrete'},
	BreakwaterConcrete: {material: 'concrete'},
	SeaWall: {material: null},
	DrainGrate: {material: null, use: 'fixture'},
	Manhole: {material: null, use: 'fixture'},
	RoadPaint: {material: null, use: 'paint'},
	RedPaint: {material: null, use: 'paint'},
	YellowPaint: {material: null, use: 'paint'},
	Shore: {material: 'water'}
};

const ById: Map<number, PictureMaterial> = new Map(
	Object.entries(Pictures).map(([name, picture]) => [ProjectedTextures[name as keyof typeof ProjectedTextures], picture])
);

/** Undefined for a number that is no picture */
export function getPictureMaterial(textureId: number): PictureMaterial | undefined {
	return ById.get(textureId);
}
