import MathUtils from "~/lib/math/MathUtils";

// Taipei 101 (#462). Its model and pictures are not public: the repo has them encrypted (resources/landmarks-enc, the
// first 12 bytes of a file are the IV, then AES-256-GCM with its tag). The key is put into the build by webpack.
// Without a key nothing here happens: the map keeps its own buildings

export const LandmarkFiles = {
	near: 'landmarks-enc/taipei_101.glb.enc',
	far: 'landmarks-enc/taipei_101_far.glb.enc'
};
export const getTextureFile = (name: 'glass' | 'metal' | 'stone'): string => `landmarks-enc/tex/taipei_101_${name}.webp.enc`;

/** Where the spire stands: the middle of the tower's outline on the map (OSM way 1339487717) */
export const Tower = {lat: 25.033667, lon: 121.56481};
/** The ground of the tower and its podium, between the four streets: the map's own buildings in here give way */
export const Site = {south: 25.03315, north: 25.03465, west: 121.56355, east: 121.5653};
/** The podium is on this side of the tower (north, east): towards Shifu Road */
const PodiumSide = [0, -1];

/** Half the width of the foot of the tower. What reaches further out to the podium's side is podium */
const TowerHalf = 34;
/** The podium on the map (OSM way 64566862), meters from the spire: it stands northwest of the tower, clear of Shifu Road and Xinyi Road */
export const Podium = {south: -24, north: 95, west: -95};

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

/**
 * The file has its podium straight west of the tower and 136 m long, which put it on Shifu Road (#509): moves and
 * squeezes it into the outline on the map. Changes what `stand` gave; the tower stays as it is
 */
export function fitPodium({position: p, normal: n}: {position: Float32Array; normal: Float32Array}, indices: Uint32Array): void {
	// Vertices joined by triangles move together, or a wall of the tower would be torn
	const parent = Uint32Array.from({length: p.length / 3}, (_, i) => i);
	const find = (i: number): number => {
		while (parent[i] !== i) {
			i = parent[i] = parent[parent[i]];
		}

		return i;
	};

	for (let i = 0; i < indices.length; i += 3) {
		parent[find(indices[i + 1])] = find(indices[i]);
		parent[find(indices[i + 2])] = find(indices[i]);
	}

	const edge = TowerHalf + 0.6;
	const isPodium = new Uint8Array(parent.length);

	for (let i = 0; i < parent.length; i++) {
		if (p[i * 3 + 2] < -edge) {
			isPodium[find(i)] = 1;
		}
	}

	// Its back wall lies in the wall of the tower, only longer
	for (let i = 0; i < parent.length; i++) {
		if (p[i * 3 + 2] < -TowerHalf + 2 && Math.abs(p[i * 3]) > edge) {
			isPodium[find(i)] = 1;
		}
	}

	let south = Infinity, north = -Infinity, west = Infinity;

	for (let i = 0; i < parent.length; i++) {
		// a canopy over the door may stick out
		if (isPodium[find(i)] && Math.abs(p[i * 3]) > edge) {
			south = Math.min(south, p[i * 3]);
			north = Math.max(north, p[i * 3]);
			west = Math.min(west, p[i * 3 + 2]);
		}
	}

	if (south >= north || west >= -edge) {
		return;
	}

	const scaleX = (Podium.north - Podium.south) / (north - south);
	const scaleZ = (Podium.west + TowerHalf) / (west + TowerHalf);

	for (let i = 0; i < parent.length; i++) {
		if (!isPodium[find(i)]) {
			continue;
		}

		p[i * 3] = Podium.south + (p[i * 3] - south) * scaleX;
		p[i * 3 + 2] = -TowerHalf + (p[i * 3 + 2] + TowerHalf) * scaleZ;

		const [nx, ny, nz] = [n[i * 3] / scaleX, n[i * 3 + 1], n[i * 3 + 2] / scaleZ];
		const length = Math.hypot(nx, ny, nz) || 1;

		n[i * 3] = nx / length;
		n[i * 3 + 1] = ny / length;
		n[i * 3 + 2] = nz / length;
	}
}
