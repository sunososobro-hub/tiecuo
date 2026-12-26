import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

// A made-up steel-sheet factory: one tall storey under a low gable roof. Meters
const WallHeight = 6;
const RoofHeight = 1.6;
const WallColors = [0xB9C0C4, 0xC2C0BA, 0x9FB3BF, 0xD6D2C4];

export const FactoryKinds = ['industrial', 'factory', 'warehouse', 'manufacture'];

export default function getFactoryStyle(
	descriptor: VectorAreaDescriptor,
	wallRandom: number,
	roofColor: number
): VectorAreaDescriptor {
	return {
		...descriptor,
		buildingLevels: 1,
		buildingHeight: WallHeight + RoofHeight,
		buildingRoofHeight: RoofHeight,
		buildingRoofType: 'gabled',
		buildingRoofOrientation: 'along',
		buildingRoofMaterial: 'metal',
		buildingRoofColor: roofColor,
		buildingFacadeMaterial: 'plaster',
		buildingFacadeColor: WallColors[Math.floor(wallRandom * WallColors.length)],
		buildingWindows: false
	};
}

// A big low block the map says nothing about: a market, a workshop, a shop hall under steel sheets
const HallMaxArea = 4000;
const HallMinRectangularity = 0.75;
const HallShare = 0.8;
const HallWallHeight: [number, number] = [4, 5];
const HallRoofHeight = 1.4;

/** `minArea`: up to here it is a house. The walls keep their own material and windows, so shops can move in */
export function getHallStyle(
	descriptor: VectorAreaDescriptor,
	{area, rectangularity, minArea, random, roofColor}: {
		area: number; rectangularity: number; minArea: number; random: number; roofColor: number;
	}
): VectorAreaDescriptor {
	if (area <= minArea || area > HallMaxArea || rectangularity < HallMinRectangularity || random >= HallShare) {
		return descriptor;
	}

	const walls = HallWallHeight[0] + random / HallShare * (HallWallHeight[1] - HallWallHeight[0]);

	return {
		...descriptor,
		buildingHeight: walls + HallRoofHeight,
		buildingRoofHeight: HallRoofHeight,
		buildingRoofType: 'gabled',
		buildingRoofOrientation: 'along',
		buildingRoofMaterial: 'metal',
		buildingRoofColor: roofColor
	};
}
