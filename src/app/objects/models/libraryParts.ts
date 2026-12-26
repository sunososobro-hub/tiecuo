import {toLinear} from "~/app/objects/models/HouseModels";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import ModelPalette, {linearToSRGB} from "~/app/objects/models/ModelPalette";
import ModelLibrary from "~/app/world/ModelLibrary";

/**
 * A part that the game can also build in code, from meshmoor: it looks the same as the built one,
 * so it takes its place, and the built one stays when it cannot be loaded.
 * @param tint the color of the nodes called `tint…`
 * @param boundingBox of the built one: the part is the same size
 */
export default async function loadLibraryPart(
	name: string, {boundingBox}: ModelSourceBuffers, tint: number = 0xFFFFFF
): Promise<ModelSourceBuffers> {
	const part = await ModelLibrary.loadModel(name);
	const tintColor = toLinear(tint);
	const color = part.color.map((x, i) => linearToSRGB(x * (part.tint[Math.floor(i / 3)] ? tintColor[i % 3] : 1)));

	// Colored by the vertices like the built models, so the palette only has to give white
	return {
		position: part.position,
		normal: part.normal,
		uv: ModelPalette.getUVs(new Float32Array(color.length).fill(1)),
		color,
		indices: part.indices,
		boundingBox
	};
}

/** Two models drawn as one */
export function joinModels(a: ModelSourceBuffers, b: ModelSourceBuffers): ModelSourceBuffers {
	const join = (x: Float32Array, y: Float32Array): Float32Array => new Float32Array([...x, ...y]);
	const first = a.position.length / 3;

	return {
		position: join(a.position, b.position),
		normal: join(a.normal, b.normal),
		uv: join(a.uv, b.uv),
		color: join(a.color, b.color),
		indices: new Uint32Array([...a.indices, ...b.indices.map(i => i + first)]),
		boundingBox: a.boundingBox
	};
}
