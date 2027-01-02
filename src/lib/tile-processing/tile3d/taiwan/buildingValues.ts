import type {BuildingColors, BuildingMaterialNumbers, LandBox, PartHouseSize, ShopSignShape} from "../../../../../mapmoor/buildings";
import {ArcadeDepth, HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {ShopSignCount, ShopSignTops} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";

// What the buildings of this game look like: colors, pictures, and the size of its own models. How they are built is in mapmoor

/** Which picture the game has for each material of a building that mapmoor knows */
export const BuildingNumbers: BuildingMaterialNumbers = {
	roof_generic_1: ExtrudedTextures.RoofGeneric1,
	roof_generic_2: ExtrudedTextures.RoofGeneric2,
	roof_generic_3: ExtrudedTextures.RoofGeneric3,
	roof_generic_4: ExtrudedTextures.RoofGeneric4,
	roof_tiles: ExtrudedTextures.RoofTiles,
	roof_metal: ExtrudedTextures.RoofMetal,
	roof_concrete: ExtrudedTextures.RoofConcrete,
	roof_thatch: ExtrudedTextures.RoofThatch,
	roof_eternit: ExtrudedTextures.RoofEternit,
	roof_grass: ExtrudedTextures.RoofGrass,
	roof_glass: ExtrudedTextures.RoofGlass,
	roof_tar: ExtrudedTextures.RoofTar,
	facade_glass: ExtrudedTextures.FacadeGlass,
	facade_brick_wall: ExtrudedTextures.FacadeBrickWall,
	facade_brick_window: ExtrudedTextures.FacadeBrickWindow,
	facade_plaster_wall: ExtrudedTextures.FacadePlasterWall,
	facade_plaster_window: ExtrudedTextures.FacadePlasterWindow,
	facade_wood_wall: ExtrudedTextures.FacadeWoodWall,
	facade_wood_window: ExtrudedTextures.FacadeWoodWindow,
	facade_block_wall: ExtrudedTextures.FacadeBlockWall,
	facade_block_window: ExtrudedTextures.FacadeBlockWindow,
	facade_tile_wall: ExtrudedTextures.FacadeTileWall,
	facade_tile_window: ExtrudedTextures.FacadeTileWindow,
	facade_pebble_wall: ExtrudedTextures.FacadePebbleWall,
	facade_pebble_window: ExtrudedTextures.FacadePebbleWindow,
	facade_stone_wall: ExtrudedTextures.FacadeStoneWall,
	facade_stone_window: ExtrudedTextures.FacadeStoneWindow
};

/** Ordinary colors only, no brands. The order and length of a list decide which building gets which */
export const Colors = {
	/** Blue, green, brick red, bare zinc */
	iron: [0x4F7FA8, 0x5B8F78, 0xA65A4A, 0xB9C0C4],
	/** Off-white, beige, pinkish, grey, pale yellow, tan, terracotta, pale green, then light blue and brown */
	tile: [0xE9E4DA, 0xD8C8AE, 0xDDBFB2, 0xBFC1BE, 0xE6DBB4, 0xC9B7A0, 0xB98D78, 0xCFD6D2, 0xB7C9D3, 0xA98F7A],
	brick: [0xB5533C, 0xA34A36, 0xC0664A],
	cement: [0xB4B3AF, 0xA5A5A2, 0xC2C0BA],
	factoryWall: [0xB9C0C4, 0xC2C0BA, 0x9FB3BF, 0xD6D2C4],
	schoolWall: [0xE9E4DA, 0xD8C8AE, 0xB98D78],
	shutter: [0x9DA3A6, 0xC9C7BF, 0x6F8F7C, 0x5C7794, 0x8C6A55],
	/** Bare wall beside a shutter (#1169): given, so a shop has one shutter at most; openBuilding.ts knows the door cell by it */
	shutterWall: 0xB9B6AE,
	templeWall: 0xA8362C,
	templeRoof: 0xE08A1E,
	/** openBuilding.ts tells the triangles of a building apart by this one and the two of the arcade: no other part may have them */
	templeRidge: 0xC8452F,
	courtyardWall: 0xA34A36,
	courtyardRoof: 0xB5452F,
	arcadePillar: 0xCFC9BD,
	arcadeCeiling: 0xCFC9BC
} as const satisfies BuildingColors;

export const HouseSize: PartHouseSize = {width: HouseWidth, depth: HouseDepth, arcadeDepth: ArcadeDepth};
/** As the models of the signs are made, tools/built/ShopSignModels.ts */
export const SignShape: ShopSignShape = {count: ShopSignCount, boardBottom: 2.72, boardTop: 3.56, tops: ShopSignTops};
/** The first street of the game, styled whether it passes for busy or not */
export const AlwaysBusy: LandBox[] = [{south: 25.0785, north: 25.0825, west: 121.4775, east: 121.4830}];
