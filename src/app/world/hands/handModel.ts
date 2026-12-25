import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {GLBGeometry} from "~/app/objects/models/parseGLB";
import {linearToSRGB} from "~/app/objects/models/ModelPalette";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

/** The file has the right hand. The left one is its mirror image, with the triangles turned so they still face out */
export default function getHandModel(hand: GLBGeometry, start: number, count: number, side: number): ModelSourceBuffers {
	const mirror = (values: Float32Array): Float32Array => values.map((value, i) => i % 3 === 0 ? value * side : value);
	const indices = hand.indices.slice(start, start + count);

	if (side < 0) {
		for (let i = 0; i < indices.length; i += 3) {
			[indices[i], indices[i + 1]] = [indices[i + 1], indices[i]];
		}
	}

	return {
		position: mirror(hand.position),
		normal: mirror(hand.normal),
		uv: hand.uv,
		color: hand.color.map(linearToSRGB),
		indices,
		boundingBox: new AABB3D(new Vec3(-1, -1, -1), new Vec3(1, 1, 1))
	};
}
