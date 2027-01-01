import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import ModelLibrary from "~/app/world/ModelLibrary";
import ModelPalette, {linearToSRGB} from "~/app/objects/models/ModelPalette";
import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {toLinear} from "~/app/objects/models/HouseModels";

// The frame that stands still around the front door of a building of the map (#988): `door_frame` of the library, made
// for a doorway of DoorWidth x DoorHeight. Its origin is the middle of the doorway on the floor, +z to the street.
// The townhouses have theirs in the curtain of the shutter (shutter_curtain_door)

/** Dark painted steel: it stands out from tiles and plaster, and goes with both leaves */
const FrameColor = 0x4c4640;

export const emptyDoorFrame = (): ModelSourceBuffers => ({
	position: new Float32Array(9), normal: new Float32Array(9), uv: new Float32Array(6),
	indices: new Uint32Array([0, 1, 2]), boundingBox: new AABB3D()
});

export default async function loadDoorFrame(): Promise<ModelSourceBuffers> {
	const {position, normal, color, tint, indices} = await ModelLibrary.loadHousePart('door_frame');
	const paint = toLinear(FrameColor);
	const painted = color.map((value, i) => tint[Math.floor(i / 3)] ? value * paint[i % 3] : value);
	// What is not in this box is not drawn: the renderer asks it who sees the frame
	const [min, max] = [Math.min, Math.max].map(pick => new Vec3(
		...[0, 1, 2].map(axis => pick(...position.filter((_, i) => i % 3 === axis))) as [number, number, number]
	));

	return {
		position, normal, indices, boundingBox: new AABB3D(min, max),
		uv: ModelPalette.getUVs(new Float32Array(color.length).fill(1)),
		color: painted.map(linearToSRGB)
	};
}
