import ModelLibrary from "~/app/world/ModelLibrary";
import {GLBGeometry} from "~/app/objects/models/parseGLB";

// The curtain of the roll-up shutters (#223). It has no small door in it: a house has one kind of opening in one place
// (#1203). In meters: x along the front as seen from the street, z = 0 at its front, y = 0 at the floor

export interface ShutterModel {
	position: Float32Array;
	normal: Float32Array;
	/** Linear */
	color: Float32Array;
	/** 1 where the color is that of the shutter of this house */
	tint: Float32Array;
	indices: Uint32Array;
}

export default async function loadShutterModel(): Promise<ShutterModel> {
	const {position, normal, color, tint, indices}: GLBGeometry = await ModelLibrary.loadHousePart('shutter_curtain');

	return {position, normal, color, tint: new Float32Array(tint), indices: new Uint32Array(indices)};
}
