/**
 * Leaves out the instances that are too small to see from here. A tile has thousands of bushes of 400 triangles each,
 * and from a few hundred meters each is one pixel.
 * @param instances x, y, z, scale and the rest, `stride` numbers each
 * @param radius of the model at scale 1, meters
 * @param smallest radius over distance of the smallest that is drawn
 */
export default function thinOut(
	instances: Float32Array,
	stride: number,
	radius: number,
	eye: {x: number; y: number; z: number},
	smallest: number
): Float32Array {
	const kept = new Float32Array(instances.length);
	let count = 0;

	for (let i = 0; i < instances.length; i += stride) {
		const distance = Math.hypot(instances[i] - eye.x, instances[i + 1] - eye.y, instances[i + 2] - eye.z);

		if (radius * instances[i + 3] < distance * smallest) {
			continue;
		}

		for (let k = 0; k < stride; k++) {
			kept[count++] = instances[i + k];
		}
	}

	return kept.subarray(0, count);
}
