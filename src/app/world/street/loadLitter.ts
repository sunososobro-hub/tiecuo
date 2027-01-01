// Litter on the sidewalks (#740; where: taiwan/roadside.ts). Its colours are in a picture of its own, which the palette does not have
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import {linearToSRGB} from "~/app/objects/models/ModelPalette";
import ModelLibrary from "~/app/world/ModelLibrary";
import openLibraryPicture from "~/app/world/libraryPicture";
import {device, Limits} from "~/app/device";
import {savesMemory} from "~/app/three/engineChoice";

export const LitterNames = ['litter_bricks', 'litter_glass', 'litter_paper', 'trash_bags'];
/** Of the models in the library (config.json may swap a model, not its folder) */
const Folder = 'styles/modern/realistic/street/';
/** The paving lies a little above the ground the data gives. Metres */
const Lift = 0.12;
/** Pixels across the picture they all share */
const WidestPicture = Math.min(1024, Limits[savesMemory ? device : 'computer'].modelPicture);

/** Fixed to the edge of quays (#915, mapmoor's `getQuayFittings`): from the same folder, with the same picture */
export const QuayFittingNames = ['bollard', 'tyreFender'];

export default async function loadLitter(name: string, object: GenericInstancedObject, lift: number = Lift): Promise<void> {
	const {position, normal, color, uv, indices, parts} = await ModelLibrary.loadModel(name);
	// one picture for all of them, in a file beside the models
	const {imageURI} = parts.find(part => part.imageURI);
	const file = new URL(imageURI, `file:///${Folder}`).pathname.slice(1);

	// about 70 m on a computer, 50 m at the lowest quality (with `smallestThing`)
	object.smallestSeen = 0.014;
	object.picture = await openLibraryPicture(file, WidestPicture);
	object.setModel({
		position: position.map((value, i) => i % 3 === 1 ? value + lift : value),
		normal,
		uv,
		color: color.map(linearToSRGB),
		indices,
		boundingBox: ModelLibrary.getBoundingBox(name)
	});
}
