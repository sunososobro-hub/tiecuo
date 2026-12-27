import ModelLibrary from "~/app/world/ModelLibrary";
import {GLBGeometry} from "~/app/objects/models/parseGLB";
import {HouseDoorway} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// The curtain of the roll-up shutters (#223), with the small door in it. In meters: x along the front as seen from the
// street, z = 0 at its front, y = 0 at the floor

/** The small door hangs so far behind the front of the shutter, as in doors.ts */
const LeafInset = 0.15;

export interface ShutterModel {
	position: Float32Array;
	normal: Float32Array;
	/** Linear */
	color: Float32Array;
	/** 1 where the color is that of the shutter of this house */
	tint: Float32Array;
	/** 1 for the small door, which is a door of its own (DoorSystem) while the shutter is down */
	leaf: Float32Array;
	indices: Uint32Array;
}

function merge(parts: {part: GLBGeometry; move: [number, number, number]; isLeaf: boolean}[]): ShutterModel {
	const count = parts.reduce((sum, {part}) => sum + part.position.length / 3, 0);
	const model: ShutterModel = {
		position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3),
		tint: new Float32Array(count), leaf: new Float32Array(count),
		indices: new Uint32Array(parts.reduce((sum, {part}) => sum + part.indices.length, 0))
	};
	let first = 0;
	let at = 0;

	for (const {part, move, isLeaf} of parts) {
		model.position.set(part.position.map((v, i) => v + move[i % 3]), first * 3);
		model.normal.set(part.normal, first * 3);
		model.color.set(part.color, first * 3);
		model.tint.set(part.tint, first);
		model.leaf.fill(isLeaf ? 1 : 0, first, first + part.tint.length);
		model.indices.set(part.indices.map(i => i + first), at);
		first += part.tint.length;
		at += part.indices.length;
	}

	return model;
}

/** @param hasDoor with a small door in it */
export default async function loadShutterModel(hasDoor: boolean): Promise<ShutterModel> {
	const [curtain, leaf] = await Promise.all([
		ModelLibrary.loadHousePart(hasDoor ? 'shutter_curtain_door' : 'shutter_curtain'),
		hasDoor ? ModelLibrary.loadModel('doorPart') : null
	]);

	return merge([
		{part: curtain, move: [0, 0, 0], isLeaf: false},
		...(leaf ? [{part: leaf, move: [HouseDoorway.left, 0, -LeafInset] as [number, number, number], isLeaf: true}] : [])
	]);
}
