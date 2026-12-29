import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

// A made-up school building: four storeys of tile under a flat roof. Meters
const Levels = 4;
const LevelHeight = 3.6;
// Off-white, beige, terracotta
const WallColors = [0xE9E4DA, 0xD8C8AE, 0xB98D78];

export default function getSchoolStyle(
	descriptor: VectorAreaDescriptor,
	wallRandom: number
): VectorAreaDescriptor {
	return {
		...descriptor,
		buildingLevels: Levels,
		buildingHeight: Levels * LevelHeight,
		buildingFacadeMaterial: 'tile',
		buildingFacadeColor: WallColors[Math.floor(wallRandom * WallColors.length)]
	};
}
