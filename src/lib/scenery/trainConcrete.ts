import type {Beside} from "~/lib/scenery/trainGround";

// How the picture of cast concrete lies on the shapes of the scenery train (#1392): its joints stand upright and level, go along with
// the line round a bend, and come round a pier a whole number of times. Meters, x to the north and z to the east; v goes down the picture.
// It is worked out as the shapes come, tens of thousands of corners at a time: nothing is made anew for each of them

/** Cosine to the line above which a wall runs along with it: its picture is counted along the line, so that it goes on round a bend */
const Along = 0.94;
/** Of the way a face looks, the part upward from which it lies rather than stands */
const Level = 0.6;
/** Something round looks more ways than this out of `Ways`, and all its upright edges are as far from its middle, but for a share of its radius */
const Sides = 6;
const Ways = 24;
const Uneven = 0.04;
/** Where the middle of a face lies in the picture: between two joints, or on a row of tie holes if it is narrower than so many meters */
const Middle = 0.5;
const MiddleNarrow = 0.625;
const Narrow = 1;
/** One thing is drawn without a break: a triangle belongs to it that has a corner in common with one of the last so many */
const Back = 12;
/** Meters two corners are apart at most that are one */
const Same = 0.006;

type Find = (x: number, z: number) => Beside | null;

/** Does triangle i hang together with one of those before it, from `first` on */
function isJoined(shape: Float32Array, i: number, first: number): boolean {
	for (let at = i * 9; at < i * 9 + 9; at += 3) {
		for (let other = i * 9 - 3; other >= Math.max(first, i - Back) * 9; other -= 3) {
			if (Math.abs(shape[at] - shape[other]) < Same && Math.abs(shape[at + 2] - shape[other + 2]) < Same && Math.abs(shape[at + 1] - shape[other + 1]) < Same) {
				return true;
			}
		}
	}

	return false;
}

/** `tile`: meters of one picture. `find`: the place of the line beside a corner of `shape`, or null */
export function layCast(shape: Float32Array, tile: number, find: Find): Float32Array {
	const count = Math.floor(shape.length / 9);
	const uv = new Float32Array(count * 6);
	/** The way each triangle looks: north, up, east */
	const looks = new Float32Array(count * 3);
	const isDone = new Uint8Array(count);

	for (let i = 0, at = 0; i < count; i++, at += 9) {
		const [bx, by, bz] = [shape[at + 3] - shape[at], shape[at + 4] - shape[at + 1], shape[at + 5] - shape[at + 2]];
		const [cx, cy, cz] = [shape[at + 6] - shape[at], shape[at + 7] - shape[at + 1], shape[at + 8] - shape[at + 2]];
		const [x, y, z] = [by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx];
		const size = Math.sqrt(x * x + y * y + z * z) || 1;

		looks[i * 3] = x / size;
		looks[i * 3 + 1] = y / size;
		looks[i * 3 + 2] = z / size;
	}

	const stands = (i: number): boolean => Math.abs(looks[i * 3 + 1]) < Level;

	/** Across the line and along it */
	const layLevel = (i: number): void => {
		const places = [0, 3, 6].map(k => find(shape[i * 9 + k], shape[i * 9 + k + 2]));
		const isBeside = places.every(Boolean);

		for (let k = 0; k < 3; k++) {
			uv[i * 6 + k * 2] = (isBeside ? places[k].right : shape[i * 9 + k * 3 + 2]) / tile;
			uv[i * 6 + k * 2 + 1] = (isBeside ? places[k].d : shape[i * 9 + k * 3]) / tile;
		}
	};

	/** What stands of the triangles from `first` to `end`, if it goes round something. Says whether it does */
	const layRound = (first: number, end: number): boolean => {
		let [lowX, highX, lowZ, highZ, top, ways] = [Infinity, -Infinity, Infinity, -Infinity, -Infinity, 0];

		for (let i = first; i < end; i++) {
			if (stands(i)) {
				ways |= 1 << Math.floor((Math.atan2(looks[i * 3 + 2], looks[i * 3]) / (2 * Math.PI) + 0.5) * Ways) % Ways;

				for (let at = i * 9; at < i * 9 + 9; at += 3) {
					lowX = Math.min(lowX, shape[at]);
					highX = Math.max(highX, shape[at]);
					lowZ = Math.min(lowZ, shape[at + 2]);
					highZ = Math.max(highZ, shape[at + 2]);
					top = Math.max(top, shape[at + 1]);
				}
			}
		}

		let sides = 0;

		for (; ways; ways &= ways - 1) {
			sides++;
		}

		const [x, z] = [(lowX + highX) / 2, (lowZ + highZ) / 2];
		let [near, far] = [Infinity, 0];

		for (let i = first; sides > Sides && i < end; i++) {
			for (let at = i * 9; stands(i) && at < i * 9 + 9; at += 3) {
				const away = Math.hypot(shape[at] - x, shape[at + 2] - z);
				near = Math.min(near, away);
				far = Math.max(far, away);
			}
		}

		if (sides <= Sides || near < far * (1 - Uneven)) {
			return false;
		}

		const times = Math.max(1, Math.round(2 * Math.PI * far / tile));

		for (let i = first; i < end; i++) {
			let start = 0;

			for (let k = 0; stands(i) && k < 3; k++) {
				const at = i * 9 + k * 3;
				let turn = Math.atan2(shape[at + 2] - z, shape[at] - x) / (2 * Math.PI);

				// over the place where a turn ends and begins
				start = k ? start : turn;
				turn += Math.round(start - turn);
				uv[i * 6 + k * 2] = turn * times;
				uv[i * 6 + k * 2 + 1] = (top - shape[at + 1]) / tile;
			}
		}

		return true;
	};

	/** All of them that look the same way as triangle i, or the other way round, are one face */
	const layFace = (i: number, end: number): void => {
		const length = Math.hypot(looks[i * 3], looks[i * 3 + 2]);
		const sign = looks[i * 3] > 0.01 || Math.abs(looks[i * 3]) <= 0.01 && looks[i * 3 + 2] > 0 ? 1 : -1;
		const [north, east] = [-looks[i * 3 + 2] / length * sign, looks[i * 3] / length * sign];
		const isOfIt = (j: number): boolean => !isDone[j] && stands(j) &&
			Math.abs(looks[j * 3] * north + looks[j * 3 + 2] * east) < 0.02;
		let [low, high, top] = [Infinity, -Infinity, -Infinity];
		const first = find(shape[i * 9], shape[i * 9 + 2]);
		let isAlong = !!first && Math.abs(first.north * north + first.east * east) > Along;

		for (let j = i; j < end; j++) {
			for (let at = j * 9; isOfIt(j) && at < j * 9 + 9; at += 3) {
				const across = shape[at] * north + shape[at + 2] * east;
				low = Math.min(low, across);
				high = Math.max(high, across);
				top = Math.max(top, shape[at + 1]);
			}
		}

		const isNarrow = high - low < Narrow;
		isAlong = isAlong && !isNarrow;

		for (let j = i; j < end; j++) {
			if (!isOfIt(j)) {
				continue;
			}

			for (let k = 0; k < 3; k++) {
				const at = j * 9 + k * 3;

				uv[j * 6 + k * 2] = isAlong ? (find(shape[at], shape[at + 2]) ?? first).d / tile :
					(shape[at] * north + shape[at + 2] * east - (low + high) / 2) / tile + (isNarrow ? MiddleNarrow : Middle);
				uv[j * 6 + k * 2 + 1] = (top - shape[at + 1]) / tile;
			}

			isDone[j] = 1;
		}
	};

	for (let first = 0, end = 1; first < count; first = end++) {
		while (end < count && isJoined(shape, end, first)) {
			end++;
		}

		const isRound = end - first > Sides && layRound(first, end);

		for (let i = first; i < end; i++) {
			if (!stands(i)) {
				layLevel(i);
			} else if (!isRound && !isDone[i]) {
				layFace(i, end);
			}
		}
	}

	return uv;
}
