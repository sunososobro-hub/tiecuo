/**
 * Paint of the parked scooters, linear RGB. The model is red: its red vertices get one of these,
 * each color is drawn as its own kind of instance, `scooter<index>`
 */
export const ScooterColors: [number, number, number][] = [
	[0.58, 0.04, 0.03], [0.72, 0.72, 0.7], [0.03, 0.035, 0.045], [0.04, 0.13, 0.42], [0.22, 0.24, 0.27], [0.8, 0.5, 0.55]
];

/** The vertex colors of the model with its red paint replaced, shading kept */
export function paintScooter(color: Float32Array, paint: number): Float32Array {
	const out = color.slice();

	for (let i = 0; i < out.length; i += 3) {
		const [r, g, b] = [color[i], color[i + 1], color[i + 2]];

		if (r > 0.2 && g < r * 0.15 && b < r * 0.15) {
			const shade = r / ScooterColors[0][0];
			ScooterColors[paint].forEach((v, k) => out[i + k] = Math.min(1, v * shade));
		}
	}

	return out;
}
