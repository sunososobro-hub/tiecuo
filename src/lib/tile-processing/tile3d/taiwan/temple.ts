import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

// A made-up temple, not a copy of any real one. Meters
const WallHeight = 4.2;
const RoofHeight = 2.2;
const WallColor = 0xA8362C;
const RoofColor = 0xE08A1E;
// Nothing else on the map has this color, so it also tells a temple from a house once the tile is built
export const TempleRidgeColor = 0xC8452F;

/** Red walls under an orange tiled gable roof; the ridge with its swallowtails is added by the handler */
export default function getTempleStyle(descriptor: VectorAreaDescriptor): VectorAreaDescriptor {
	return {
		...descriptor,
		buildingLevels: 1,
		buildingHeight: WallHeight + RoofHeight,
		buildingRoofHeight: RoofHeight,
		buildingRoofType: 'gabled',
		buildingRoofOrientation: 'along',
		buildingRoofMaterial: 'tiles',
		buildingRoofColor: RoofColor,
		buildingFacadeMaterial: 'plaster',
		buildingFacadeColor: WallColor,
		buildingWindows: false
	};
}
