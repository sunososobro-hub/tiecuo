import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import SeededRandom from "~/lib/math/SeededRandom";
import getFactoryStyle, {FactoryKinds, getHallStyle} from "~/lib/tile-processing/tile3d/taiwan/factory";
import getSanheyuanStyle from "~/lib/tile-processing/tile3d/taiwan/sanheyuan";
import getSchoolStyle from "~/lib/tile-processing/tile3d/taiwan/school";
import {isPlain} from "~/lib/tile-processing/tile3d/taiwan/rowHouses";
import getTempleStyle from "~/lib/tile-processing/tile3d/taiwan/temple";

// All sizes are in meters or square meters
const HouseMinArea = 25;
const HouseMaxArea = 250;
const TowerMinLevels = 10;
const HouseLevelHeight = 3.3;
const HouseMinLevels = 2;
const HouseMaxLevels = 4;

const IronRoofMinLevels = 2;
const IronRoofMaxLevels = 6;
const IronRoofProbability = 0.55;
const IronRoofMinRectangularity = 0.75;
const IronWallHeight = 2.4;
const IronGableHeight = 1.1;

const UntaggedFacadeColor = 0xffffff;
// The rest is grey trowelled cement (the plaster texture)
const TileFacadeShare = 0.54;
const PebbleFacadeShare = 0.16;
const BrickFacadeShare = 0.14;

// Corrugated steel: blue, green, brick red, bare zinc
export const IronColors: number[] = [0x4F7FA8, 0x5B8F78, 0xA65A4A, 0xB9C0C4];
// Small ceramic tiles and pebble dash, the same palette as /street/: off-white, beige, pinkish, grey,
// pale yellow, tan, terracotta, pale green, then light blue and brown
export const TileColors: number[] = [
	0xE9E4DA, 0xD8C8AE, 0xDDBFB2, 0xBFC1BE, 0xE6DBB4, 0xC9B7A0, 0xB98D78, 0xCFD6D2, 0xB7C9D3, 0xA98F7A
];
export const BrickColors: number[] = [0xB5533C, 0xA34A36, 0xC0664A];
export const CementColors: number[] = [0xB4B3AF, 0xA5A5A2, 0xC2C0BA];

export interface IronRoof {
	color: number;
	wallHeight: number;
	gableHeight: number;
}

export interface TaiwanBuildingStyle {
	descriptor: VectorAreaDescriptor;
	ironRoof: IronRoof | null;
	templeRidge?: boolean;
	schoolCorridors?: boolean;
}

function pick(list: number[], random: number): number {
	return list[Math.floor(random * list.length)];
}

/**
 * Fills in what OSM doesn't say about a building with what it would most likely look like in Taiwan.
 * Explicitly tagged heights, roofs and facades are never overridden.
 */
export default function getTaiwanBuildingStyle(
	descriptor: VectorAreaDescriptor,
	{id, area, rectangularity, isCourtyard}: {id: number; area: number; rectangularity: number; isCourtyard?: boolean}
): TaiwanBuildingStyle {
	const result: VectorAreaDescriptor = {...descriptor};

	if (descriptor.type !== 'building' || !descriptor.buildingWindows) {
		return {descriptor: result, ironRoof: null};
	}

	// Only where OSM says nothing about its shape
	if (
		descriptor.buildingKind === 'temple' &&
		descriptor.buildingFoundation &&
		descriptor.buildingRoofType === 'flat' &&
		descriptor.buildingRoofMaterial === 'default' &&
		descriptor.buildingFacadeColor === UntaggedFacadeColor
	) {
		return {descriptor: getTempleStyle(result), ironRoof: null, templeRidge: true};
	}

	if (
		FactoryKinds.includes(descriptor.buildingKind) &&
		descriptor.buildingFoundation &&
		descriptor.buildingRoofType === 'flat' &&
		descriptor.buildingRoofMaterial === 'default' &&
		descriptor.buildingFacadeColor === UntaggedFacadeColor
	) {
		const random = new SeededRandom(id);
		const roofColor = pick(IronColors, random.generate());

		return {descriptor: getFactoryStyle(result, random.generate(), roofColor), ironRoof: null};
	}

	if (
		descriptor.buildingKind === 'school' &&
		descriptor.buildingFoundation &&
		descriptor.buildingRoofType === 'flat' &&
		descriptor.buildingRoofMaterial === 'default' &&
		descriptor.buildingFacadeColor === UntaggedFacadeColor
	) {
		return {
			descriptor: getSchoolStyle(result, new SeededRandom(id).generate()),
			ironRoof: null,
			schoolCorridors: true
		};
	}

	// A U of three wings that the map says nothing else about
	if (isCourtyard && isPlain(descriptor)) {
		return {descriptor: getSanheyuanStyle(result), ironRoof: null};
	}

	// The order of these calls defines how every building looks, append new ones to the end
	const rnd = new SeededRandom(id);
	const levelsRandom = rnd.generate();
	let facadeRandom = rnd.generate();
	const ironRandom = rnd.generate();
	const ironColorRandom = rnd.generate();
	let facadeMaterialRandom = rnd.generate();

	// Houses cut from one outline are one continuous wall: same facade material and color for all of
	// them, drawn from the original outline's seed in the same positions as an uncut building (#339)
	if (descriptor.buildingFacadeSeed !== undefined && descriptor.buildingFacadeSeed !== id) {
		const facadeRnd = new SeededRandom(descriptor.buildingFacadeSeed);

		facadeRnd.generate();
		facadeRandom = facadeRnd.generate();
		facadeRnd.generate();
		facadeRnd.generate();
		facadeMaterialRandom = facadeRnd.generate();
	}

	const isHouseSized = area >= HouseMinArea && area <= HouseMaxArea;
	const isRoofUntagged = descriptor.buildingRoofType === 'flat' && descriptor.buildingRoofMaterial === 'default';
	// Foundation is only added to buildings which have no height or level tags at all
	const isHeightUntagged = descriptor.buildingFoundation;

	if (isHouseSized && isHeightUntagged && descriptor.buildingRoofHeight === 0) {
		const levels = HouseMinLevels + Math.floor(levelsRandom * (HouseMaxLevels - HouseMinLevels + 1));

		result.buildingLevels = levels;
		result.buildingHeight = levels * HouseLevelHeight;
	}

	if (descriptor.buildingFacadeMaterial === 'plaster' && descriptor.buildingFacadeColor === UntaggedFacadeColor) {
		let palette = TileColors;

		if (facadeMaterialRandom < TileFacadeShare) {
			result.buildingFacadeMaterial = 'tile';
		} else if (facadeMaterialRandom < TileFacadeShare + PebbleFacadeShare) {
			result.buildingFacadeMaterial = 'pebble';
		} else if (facadeMaterialRandom < TileFacadeShare + PebbleFacadeShare + BrickFacadeShare) {
			result.buildingFacadeMaterial = 'brick';
			palette = BrickColors;
		} else {
			palette = CementColors;
		}

		result.buildingFacadeColor = pick(palette, facadeRandom);

		// Towers are offices and new housing: glass curtain walls and stone, some still tiled (#407)
		if (result.buildingLevels >= TowerMinLevels) {
			const share = facadeMaterialRandom / (TileFacadeShare + PebbleFacadeShare + BrickFacadeShare) % 1;

			result.buildingFacadeMaterial = share < 0.4 ? 'glass' : share < 0.75 ? 'stone' : 'tile';
			result.buildingFacadeColor = pick(TileColors, facadeRandom);
		}
	}

	const hasIronRoof = isHouseSized &&
		isRoofUntagged &&
		rectangularity >= IronRoofMinRectangularity &&
		result.buildingMinHeight === 0 &&
		result.buildingLevels >= IronRoofMinLevels &&
		result.buildingLevels <= IronRoofMaxLevels &&
		ironRandom < IronRoofProbability;

	return {
		descriptor: isPlain(descriptor) ? getHallStyle(result, {
			area, rectangularity, minArea: HouseMaxArea, random: ironRandom, roofColor: pick(IronColors, ironColorRandom)
		}) : result,
		ironRoof: hasIronRoof ? {
			color: pick(IronColors, ironColorRandom),
			wallHeight: IronWallHeight,
			gableHeight: IronGableHeight
		} : null
	};
}
