import Mat4 from "~/lib/math/Mat4";
import MathUtils from "~/lib/math/MathUtils";

/** The view of the hands is their own, or running and the settings would stretch them. Degrees */
const Fov = 52;
const UprightFov = 62;
/** In meters. The near plane of the street would cut the wrists off */
const Near = 0.02;
const Far = 5;
/** The part of the depth range the hands get, right at the near plane, so no wall is ever in front of them */
const DepthShare = 0.02;

/** @param street the jittered projection of the street: the hands have to shake with it or their edges are not smoothed */
export default function getHandProjection(aspect: number, street: Mat4): Mat4 {
	const matrix = Mat4.perspective(MathUtils.toRad(aspect < 1 ? UprightFov : Fov), aspect, Near, Far);
	const {values} = matrix;

	values[8] = street.values[8];
	values[9] = street.values[9];

	// Depth goes from -1 (near) to 1: z' = z * share - w * (1 - share)
	for (let column = 0; column < 4; column++) {
		const z = column * 4 + 2;
		values[z] = values[z] * DepthShare - values[z + 1] * (1 - DepthShare);
	}

	return matrix;
}
