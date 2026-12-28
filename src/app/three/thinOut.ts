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
	// No culling and no shadow bands: keep the same output ownership without visiting every record.
	if (smallest <= 0 && reaches.length === 0) {
		return {instances: instances.slice(), counts: []};
	}

	const total = instances.length / stride;
	const bands = new Int8Array(total);
	const sizes = new Array(reaches.length + 1).fill(0);
	const {x: eyeX, y: eyeY, z: eyeZ} = eye;

	for (let i = 0; i < total; i++) {
		const at = i * stride;
		// Local map metres: no overflow in the squared distance.
		const dx = instances[at] - eyeX, dy = instances[at + 1] - eyeY, dz = instances[at + 2] - eyeZ;
		const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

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
			// The stride is a handful of numbers. Avoid creating one typed-array view per instance.
			const from = i * stride;
			const to = next[bands[i]]++ * stride;

			for (let k = 0; k < stride; k++) {
				kept[to + k] = instances[from + k];
			}
		}
	}

	return {instances: kept, counts: starts.slice(1)};
}
