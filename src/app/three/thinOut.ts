export interface ThinnedOut {
	/** The instances that are left, the nearest band first */
	instances: Float32Array;
	/** For each reach: how many of them, from the start, are within it */
	counts: number[];
}

/**
 * Leaves out the instances that are too small to see from here, and sorts the rest into bands by distance.
 * A tile has thousands of bushes of 400 triangles each, and from a few hundred meters each is one pixel;
 * and a shadow map that covers 50 meters needs only what is within them.
 * @param instances x, y, z, scale and the rest, `stride` numbers each
 * @param radius of the model at scale 1, meters
 * @param smallest radius over distance of the smallest that is drawn; 0 keeps all
 * @param reaches distances in meters, rising
 */
export default function thinOut(
	instances: Float32Array,
	stride: number,
	radius: number,
	eye: {x: number; y: number; z: number},
	smallest: number,
	reaches: number[]
): ThinnedOut {
	const total = instances.length / stride;
	const bands = new Int8Array(total);
	const sizes = new Array(reaches.length + 1).fill(0);

	for (let i = 0; i < total; i++) {
		const at = i * stride;
		const distance = Math.hypot(instances[at] - eye.x, instances[at + 1] - eye.y, instances[at + 2] - eye.z);

		if (smallest > 0 && radius * instances[at + 3] < distance * smallest) {
			bands[i] = -1;
			continue;
		}

		let band = 0;

		while (band < reaches.length && distance > reaches[band]) {
			++band;
		}

		bands[i] = band;
		++sizes[band];
	}

	const starts = sizes.map((_, band) => sizes.slice(0, band).reduce((sum, size) => sum + size, 0));
	const kept = new Float32Array((starts[reaches.length] + sizes[reaches.length]) * stride);
	const next = [...starts];

	for (let i = 0; i < total; i++) {
		if (bands[i] >= 0) {
			kept.set(instances.subarray(i * stride, (i + 1) * stride), next[bands[i]]++ * stride);
		}
	}

	return {instances: kept, counts: starts.slice(1)};
}
