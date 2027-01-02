// The walls against the sea that are in the way (mapmoor#119). Garden walls are only drawn, one walks through them (#950); one that is
// twice as high as a person is not. Those one can look over stay as all other garden walls. Nor does anybody go through the wall between
// a road and a channel (mapmoor#171), low as it is: water is behind it

/** Meters */
const LeastHeight = 2;
/** So far below the lower end: the ground is not even. Meters */
const Below = 1;

/**
 * @param faces of mapmoor's `createSeaWalls`, `createRoadBarriers` or `createRoadWalls`: x, z, x, z and the height at both ends
 * @param least those lower than this are left out, meters
 * @returns six numbers for each that is in the way: x, z, x, z, bottom, top, in the heights of the map
 */
export default async function getSolidWalls(
	faces: Float32Array, scale: number, getHeights: (positions: Float64Array) => Promise<Float64Array>, least: number = LeastHeight
): Promise<Float32Array | null> {
	const high = Array.from({length: faces.length / 6}, (_, i) => faces.subarray(i * 6, i * 6 + 6))
		.filter(([, , , , a, b]) => Math.max(a, b) >= least * scale);

	if (high.length === 0) {
		return null;
	}

	const ground = await getHeights(Float64Array.from(high.flatMap(([ax, az, bx, bz]) => [ax, az, bx, bz])));

	return Float32Array.from(high.flatMap(([ax, az, bx, bz, heightA, heightB], i) => {
		const [a, b] = [ground[i * 2] * scale, ground[i * 2 + 1] * scale];

		return [ax, az, bx, bz, Math.min(a, b) - Below * scale, Math.max(a + heightA, b + heightB)];
	}));
}
