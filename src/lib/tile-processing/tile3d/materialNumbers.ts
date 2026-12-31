import type {GroundMaterial, GroundMaterialNumbers} from "../../../../mapmoor/roads";
import {ProjectedTextures} from "./textures";

/** Which picture the game has for each material of the ground that mapmoor knows */
export const MaterialNumbers: GroundMaterialNumbers = {
	water: ProjectedTextures.Water,
	paving_stones: ProjectedTextures.Pavement,
	asphalt: ProjectedTextures.Asphalt,
	cobblestone: ProjectedTextures.Cobblestone,
	football_pitch: ProjectedTextures.FootballPitch,
	basketball_pitch: ProjectedTextures.BasketballPitch,
	tennis_court: ProjectedTextures.TennisCourt,
	manicured_grass: ProjectedTextures.ManicuredGrass,
	cycleway: ProjectedTextures.Cycleway,
	railway: ProjectedTextures.Railway,
	rock: ProjectedTextures.Rock,
	sand: ProjectedTextures.Sand,
	hedge: ProjectedTextures.Hedge,
	wood_fence: ProjectedTextures.WoodFence,
	concrete_fence: ProjectedTextures.ConcreteFence,
	asphalt_road: ProjectedTextures.AsphaltRoad,
	asphalt_unmarked_road: ProjectedTextures.AsphaltUnmarkedRoad,
	concrete_road: ProjectedTextures.ConcreteRoad,
	concrete_unmarked_road: ProjectedTextures.ConcreteUnmarkedRoad,
	concrete_intersection: ProjectedTextures.ConcreteIntersection,
	wood_road: ProjectedTextures.WoodRoad,
	helipad: ProjectedTextures.Helipad,
	garden: ProjectedTextures.Garden,
	soil: ProjectedTextures.Soil,
	grass: ProjectedTextures.Grass,
	forest_floor: ProjectedTextures.ForestFloor,
	chain_link_fence: ProjectedTextures.ChainLinkFence,
	metal_fence: ProjectedTextures.MetalFence,
	stone_wall: ProjectedTextures.StoneWall,
	concrete_wall: ProjectedTextures.ConcreteWall,
	farmland_1: ProjectedTextures.Farmland0,
	farmland_2: ProjectedTextures.Farmland1,
	farmland_3: ProjectedTextures.Farmland2,
	gravel: ProjectedTextures.Gravel,
	dirt_road: ProjectedTextures.DirtRoad,
	sand_road: ProjectedTextures.SandRoad,
	railway_top: ProjectedTextures.RailwayTop,
	rail: ProjectedTextures.Rail,
	generic_pitch: ProjectedTextures.GenericPitch,
	concrete: ProjectedTextures.Concrete,
	drain_grate: ProjectedTextures.DrainGrate,
	manhole: ProjectedTextures.Manhole,
	road_paint: ProjectedTextures.RoadPaint,
	red_paint: ProjectedTextures.RedPaint,
	shore: ProjectedTextures.Shore
};

const Names = new Map(Object.entries(MaterialNumbers).map(([name, textureId]) => [textureId, <GroundMaterial>name]));

export const getMaterialName = (textureId: number): GroundMaterial => Names.get(textureId);
