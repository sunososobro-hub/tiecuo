// The picture that landOpening.ts reads: full above a ditch, empty where the land is whole (#1156)

/** Pixels along a side, and how many to a meter: 128 m, far more than one can look down into a ditch */
export const OpeningSize = 512;
const PerMeter = 4;
export const OpeningReach = OpeningSize / PerMeter / 2;
/** The picture moves with the camera, so many meters at a time */
export const OpeningStep = 16;
/** Meters over which the picture goes from full to empty around an opening: with these its edge is sharper than a pixel */
const Fade = 0.5;
/** @param triangles x and z of each corner, from the corner of the picture @returns whether anything of them is in it */
export function drawOpening(pixels: Uint8Array, triangles: Float32Array, offsetX: number, offsetZ: number): boolean {
	let isSeen = false;

	for (let i = 0; i < triangles.length; i += 6) {
		const corners = [0, 2, 4].map(k => [(triangles[i + k] + offsetX) * PerMeter - 0.5, (triangles[i + k + 1] + offsetZ) * PerMeter - 0.5]);
		const [rows, columns] = [0, 1].map(k => corners.map(corner => corner[k]));
		const margin = Fade * PerMeter;
		const [top, bottom] = [Math.max(0, Math.ceil(Math.min(...rows) - margin)), Math.min(OpeningSize - 1, Math.floor(Math.max(...rows) + margin))];
		const [left, right] = [Math.max(0, Math.ceil(Math.min(...columns) - margin)), Math.min(OpeningSize - 1, Math.floor(Math.max(...columns) + margin))];

		for (let row = top; row <= bottom; row++) {
			for (let column = left; column <= right; column++) {
				const value = Math.round(255 * Math.max(0, 1 - getDistance(row, column, corners) / margin));
				const at = row * OpeningSize + column;

				isSeen = true;
				pixels[at] = Math.max(pixels[at], value);
			}
		}
	}

	return isSeen;
}

/** To a triangle, 0 in it */
function getDistance(x: number, z: number, corners: number[][]): number {
	let square = Infinity;
	let [left, right] = [false, false];

	for (let i = 0; i < 3; i++) {
		const [[ax, az], [bx, bz]] = [corners[i], corners[(i + 1) % 3]];
		const [dx, dz] = [bx - ax, bz - az];
		const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
		const side = dx * (z - az) - dz * (x - ax);

		square = Math.min(square, (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2);
		left ||= side > 0;
		right ||= side < 0;
	}

	return left && right ? Math.sqrt(square) : 0;
}

/** Whether a place lies in one of the triangles */
export const isInTriangles = (triangles: Float32Array, x: number, z: number): boolean => findTriangle(triangles, x, z) >= 0;

/** Which of the triangles a place lies in, -1 for none */
export function findTriangle(triangles: Float32Array, x: number, z: number): number {
	for (let i = 0; i < triangles.length; i += 6) {
		const corners = [0, 2, 4].map(k => [triangles[i + k], triangles[i + k + 1]]);

		if (getDistance(x, z, corners) === 0) {
			return i / 6;
		}
	}

	return -1;
}
