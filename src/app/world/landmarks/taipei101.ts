import MathUtils from "~/lib/math/MathUtils";

// Taipei 101 (#462). Its model and pictures are not public: the repo has them encrypted (resources/landmarks-enc, the
// first 12 bytes of a file are the IV, then AES-256-GCM with its tag). The key is put into the build by webpack.
// Without a key nothing here happens: the map keeps its own buildings

export const LandmarkFiles = {
	near: 'landmarks-enc/taipei_101.glb.enc',
	far: 'landmarks-enc/taipei_101_far.glb.enc'
};
export const getTextureFile = (name: 'glass' | 'metal' | 'stone'): string => `landmarks-enc/tex/taipei_101_${name}.webp.enc`;

/** Where the spire stands */
export const Tower = {lat: 25.03397, lon: 121.56451};
/** The ground of the tower and its podium, between the four streets: the map's own buildings in here give way */
export const Site = {south: 25.03315, north: 25.03465, west: 121.56355, east: 121.56505};
/** The podium is on this side of the tower (north, east): towards Shifu Road */
const PodiumSide = [0, -1];

export const getLandmarkKey = (): string => typeof LANDMARK_KEY === 'string' ? LANDMARK_KEY : '';

/** `x` north and `z` east, in Mercator meters */
export function isOnSite(x: number, z: number): boolean {
	const {lat, lon} = MathUtils.meters2degrees(x, z);

	return lat > Site.south && lat < Site.north && lon > Site.west && lon < Site.east;
}

export async function decrypt(data: ArrayBuffer, key: string): Promise<ArrayBuffer> {
	const raw = Uint8Array.from(atob(key), c => c.charCodeAt(0));
	const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);

	return crypto.subtle.decrypt({name: 'AES-GCM', iv: new Uint8Array(data, 0, 12)}, aes, new Uint8Array(data, 12));
}

/**
 * Turns a model (Y up, meters) to the map's x north, y up, z east: the spire over the origin, the lowest point on the
 * ground, and the podium on its side of the tower, however the file was drawn (by quarter turns)
 */
export function stand(position: Float32Array, normal: Float32Array): {position: Float32Array; normal: Float32Array} {
	const turn = (from: Float32Array): Float32Array => {
		const to = new Float32Array(from.length);

		for (let i = 0; i < from.length; i += 3) {
			to[i] = -from[i + 2];
			to[i + 1] = from[i + 1];
			to[i + 2] = from[i];
		}

		return to;
	};
	const p = turn(position);
	const n = turn(normal);
	let bottom = Infinity, top = -Infinity;

	for (let i = 1; i < p.length; i += 3) {
		bottom = Math.min(bottom, p[i]);
		top = Math.max(top, p[i]);
	}

	let spireX = 0, spireZ = 0, count = 0;
	const low = [Infinity, -Infinity, Infinity, -Infinity];

	for (let i = 0; i < p.length; i += 3) {
		if (p[i + 1] > top - 1) {
			spireX += p[i];
			spireZ += p[i + 2];
			count++;
		}

		if (p[i + 1] < bottom + 40) {
			low[0] = Math.min(low[0], p[i]);
			low[1] = Math.max(low[1], p[i]);
			low[2] = Math.min(low[2], p[i + 2]);
			low[3] = Math.max(low[3], p[i + 2]);
		}
	}

	spireX /= count;
	spireZ /= count;

	const [dx, dz] = [(low[0] + low[1]) / 2 - spireX, (low[2] + low[3]) / 2 - spireZ];
	// cos and sin of the quarter turns
	const quarters = [[1, 0], [0, 1], [-1, 0], [0, -1]];
	const towards = ([c, s]: number[]): number => (dx * c - dz * s) * PodiumSide[0] + (dx * s + dz * c) * PodiumSide[1];
	// a podium that is all around the tower has no side
	const [c, s] = Math.hypot(dx, dz) > 10 ? quarters.reduce((a, b) => towards(b) > towards(a) ? b : a) : quarters[0];

	for (let i = 0; i < p.length; i += 3) {
		const [x, z] = [p[i] - spireX, p[i + 2] - spireZ];
		const [nx, nz] = [n[i], n[i + 2]];

		p[i] = x * c - z * s;
		p[i + 1] -= bottom;
		p[i + 2] = x * s + z * c;
		n[i] = nx * c - nz * s;
		n[i + 2] = nx * s + nz * c;
	}

	return {position: p, normal: n};
}
