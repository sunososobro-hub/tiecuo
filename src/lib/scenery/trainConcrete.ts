import type {Beside} from "~/lib/scenery/trainGround";

// How the picture of cast concrete lies on the shapes of the scenery train (#1392): its joints stand upright and level, go along with
// the line round a bend, and come round a pier a whole number of times. Meters, x to the north and z to the east; v goes down the picture

/** Cosine to the line above which a wall runs along with it: its picture is counted along the line, so that it goes on round a bend */
const Along = 0.94;
/** Share of its height by which a face that looks up or down may lean, and is laid on from above all the same */
const Level = 0.6;
/** Something round has more upright edges than this, all as far from its middle, but for a share of its radius */
const Corners = 8;
const Uneven = 0.04;
/** Where the middle of a face lies in the picture: between two joints, or on a row of tie holes if it is narrower than so many meters */
const Middle = 0.5;
const MiddleNarrow = 0.625;
const Narrow = 1;

const keyOf = (shape: Float32Array, i: number): string => `${Math.round(shape[i] * 100)},${Math.round(shape[i + 1] * 100)},${Math.round(shape[i + 2] * 100)}`;

/** Of each triangle, the first one of those it hangs together with */
function findBodies(shape: Float32Array): number[] {
	const parent = Array.from({length: shape.length / 9}, (_, i) => i);
	const find = (i: number): number => {
		while (parent[i] !== i) {
			i = parent[i] = parent[parent[i]];
		}

		return i;
	};
	const seen: Map<string, number> = new Map();

	for (let corner = 0; corner < shape.length / 3; corner++) {
		const key = keyOf(shape, corner * 3);
		const triangle = Math.floor(corner / 3);
		const other = seen.get(key);

		if (other === undefined) {
			seen.set(key, triangle);
		} else {
			parent[find(triangle)] = find(other);
		}
	}

	return parent.map((_, i) => find(i));
}

/** The middle and the radius, if these upright faces go round something */
function findRound(shape: Float32Array, triangles: number[]): {x: number; z: number; radius: number} | null {
	const corners = new Map(triangles.flatMap(i => [0, 3, 6].map(k => [`${shape[i * 9 + k].toFixed(2)},${shape[i * 9 + k + 2].toFixed(2)}`, i * 9 + k] as const)));

	if (corners.size <= Corners) {
		return null;
	}

	const places = [...corners.values()].map(at => [shape[at], shape[at + 2]]);
	const [x, z] = [0, 1].map(axis => (Math.min(...places.map(p => p[axis])) + Math.max(...places.map(p => p[axis]))) / 2);
	const away = places.map(p => Math.hypot(p[0] - x, p[1] - z));
	const radius = Math.max(...away);

	return Math.min(...away) > radius * (1 - Uneven) ? {x, z, radius} : null;
}

/** `tile`: meters of one picture. `find`: the place of the line beside a corner of `shape`, or null */
export function layCast(shape: Float32Array, tile: number, find: (x: number, z: number) => Beside | null): Float32Array {
	const count = shape.length / 9;
	const uv = new Float32Array(count * 6);
	const bodies = findBodies(shape);
	/** The way each triangle looks; a wall has no second number */
	const looks: number[][] = [];
	const walls: Map<number, number[]> = new Map();

	for (let i = 0; i < count; i++) {
		const [b, c] = [3, 6].map(k => [0, 1, 2].map(axis => shape[i * 9 + k + axis] - shape[i * 9 + axis]));
		const look = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
		const size = Math.hypot(...look) || 1;
		looks.push(look.map(value => value / size));

		if (Math.abs(looks[i][1]) < Level) {
			walls.set(bodies[i], [...walls.get(bodies[i]) ?? [], i]);
		} else {
			// across the line and along it
			const places = [0, 3, 6].map(k => find(shape[i * 9 + k], shape[i * 9 + k + 2]));

			for (let k = 0; k < 3; k++) {
				uv[i * 6 + k * 2] = (places.every(Boolean) ? places[k].right : shape[i * 9 + k * 3 + 2]) / tile;
				uv[i * 6 + k * 2 + 1] = (places.every(Boolean) ? places[k].d : shape[i * 9 + k * 3]) / tile;
			}
		}
	}

	for (const triangles of walls.values()) {
		const round = findRound(shape, triangles);

		if (round) {
			const top = Math.max(...triangles.flatMap(i => [1, 4, 7].map(k => shape[i * 9 + k])));
			const times = Math.max(1, Math.round(2 * Math.PI * round.radius / tile));

			for (const i of triangles) {
				const turns = [0, 3, 6].map(k => Math.atan2(shape[i * 9 + k + 2] - round.z, shape[i * 9 + k] - round.x) / (2 * Math.PI));

				for (let k = 0; k < 3; k++) {
					// over the place where a turn ends and begins
					const turn = turns[k] + Math.round(turns[0] - turns[k]);
					uv[i * 6 + k * 2] = turn * times;
					uv[i * 6 + k * 2 + 1] = (top - shape[i * 9 + k * 3 + 1]) / tile;
				}
			}

			continue;
		}

		// what looks the same way, or the other way round, is one face of it
		const faces: Map<string, {side: number[]; of: number[]}> = new Map();

		for (const i of triangles) {
			const length = Math.hypot(looks[i][0], looks[i][2]);
			const sign = looks[i][0] > 0.01 || Math.abs(looks[i][0]) <= 0.01 && looks[i][2] > 0 ? 1 : -1;
			const side = [-looks[i][2] / length * sign, looks[i][0] / length * sign];
			const key = side.map(value => Math.round(value * 50)).join();

			if (!faces.has(key)) {
				faces.set(key, {side, of: []});
			}

			faces.get(key).of.push(i);
		}

		for (const {side: [north, east], of} of faces.values()) {
			const corners = of.flatMap(i => [i * 9, i * 9 + 3, i * 9 + 6]);
			const top = Math.max(...corners.map(at => shape[at + 1]));
			const across = corners.map(at => shape[at] * north + shape[at + 2] * east);
			const [low, high] = [Math.min(...across), Math.max(...across)];
			const first = find(shape[corners[0]], shape[corners[0] + 2]);
			const places = first && Math.abs(first.north * north + first.east * east) > Along ?
				corners.map(at => find(shape[at], shape[at + 2])) : [];
			const isAlong = places.length > 0 && places.every(Boolean) && high - low > Narrow;

			corners.forEach((at, k) => {
				uv[at / 3 * 2] = isAlong ? places[k].d / tile : (across[k] - (low + high) / 2) / tile + (high - low < Narrow ? MiddleNarrow : Middle);
				uv[at / 3 * 2 + 1] = (top - shape[at + 1]) / tile;
			});
		}
	}

	return uv;
}
