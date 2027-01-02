import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

// Boxes that throw the shadows of other things: many kinds of things, one draw for each shadow map (#1330)

/** Of a thing that throws a shadow, how much of its box does it for it: inside, or it would stand in its own shadow */
const ShadowInset = 0.04;

/** Nobody sees it: a cube of 1 m that throws the shadows of all of them at once, one draw and not one for each kind */
export function createShadowBox(): ModelSourceBuffers {
	const position: number[] = [], normal: number[] = [], indices: number[] = [];

	for (let axis = 0; axis < 3; axis++) {
		for (const side of [-1, 1]) {
			const at = position.length / 3;

			for (const [u, v] of [[-side, -1], [side, -1], [side, 1], [-side, 1]]) {
				for (let k = 0; k < 3; k++) {
					position.push((k === axis ? side : k === (axis + 1) % 3 ? u : v) / 2);
					normal.push(k === axis ? side : 0);
				}
			}

			indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
		}
	}

	return {
		position: new Float32Array(position), normal: new Float32Array(normal), uv: new Float32Array(position.length / 3 * 2),
		indices: new Uint32Array(indices), boundingBox: new AABB3D(new Vec3(-0.5, -0.5, -0.5), new Vec3(0.5, 0.5, 0.5))
	};
}

/** Where that cube stands for one of them. `place`: as in the instances, x, y, z, scale, turn, wider, higher, deeper */
export function getShadowPlace({min, max}: AABB3D, [x, y, z, scale, turn, ...stretch]: number[]): number[] {
	const [ends, c, s] = [[[min.x, max.x], [min.y, max.y], [min.z, max.z]], Math.cos(turn), Math.sin(turn)];
	const [mx, my, mz] = ends.map(([a, b], i) => (a + b) / 2 * stretch[i] * scale);
	const sizes = ends.map(([a, b], i) => (b - a) * stretch[i] - ShadowInset * 2);
	// How far it is seen goes by the scale: the cube is as large as the longest side, and less so the other ways
	const largest = Math.max(...sizes);

	return [x + c * mx + s * mz, y + my, z + c * mz - s * mx, largest * scale, turn, ...sizes.map(size => size / largest)];
}
