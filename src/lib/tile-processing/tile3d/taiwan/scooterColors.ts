/**
 * Paint of the parked scooters, linear RGB. The model is red: its red vertices get one of these,
 * each color is drawn as its own kind of instance, `scooter<index>`
 */
export const ScooterColors: [number, number, number][] = [
	[0.58, 0.04, 0.03], [0.72, 0.72, 0.7], [0.03, 0.035, 0.045], [0.04, 0.13, 0.42], [0.22, 0.24, 0.27], [0.8, 0.5, 0.55]
];

/** The body is painted, the tail light is a deeper red and stays */
const isPaint = (r: number, g: number, b: number): boolean => r > 0.2 && g < r * 0.15 && b < r * 0.15 && g > r * 0.045;

/** The vertex colors of the model with its red paint replaced, shading kept */
export function paintScooter(color: Float32Array, paint: number): Float32Array {
	const out = color.slice();

	for (let i = 0; i < out.length; i += 3) {
		const [r, g, b] = [color[i], color[i + 1], color[i + 2]];

		if (isPaint(r, g, b)) {
			const shade = r / ScooterColors[0][0];
			ScooterColors[paint].forEach((v, k) => out[i + k] = Math.min(1, v * shade));
		}
	}

	return out;
}

/** The triangles of the model without its side stand, for one that is being ridden */
export function foldStand(position: Float32Array, indices: Uint32Array): Uint32Array {
	const isLeg = (v: number): boolean => {
		const [x, y, z] = position.subarray(v * 3, v * 3 + 3);

		return x > 0.085 && x < 0.18 && y < 0.225 && z > -0.115 && z < 0;
	};
	const reachesDown = (v: number): boolean => position[v * 3 + 1] < 0.15;

	return indices.filter((_, i) => {
		const corners = Array.from(indices.subarray(i - i % 3, i - i % 3 + 3));

		return !(corners.every(isLeg) && corners.some(reachesDown));
	});
}
