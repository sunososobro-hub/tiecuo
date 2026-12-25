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
