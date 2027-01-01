// The way to one place from everywhere around it (#1148, W5): worked out once, a few squares in each frame, and then good for any number of
// them at no cost. Pure numbers. 自己寫 到一點的路線圖：partmoor 的 horde 只會直直走，房子多的街上有四成會卡在屋角
import {isStraight, Spot} from "./way";

export interface Field {
	to: Spot;
	/** Map units: the side of a square */
	cell: number;
	/** Squares from the middle to the edge */
	half: number;
	/** For each square the next one on the way, its own number for the first; -1 not reached */
	next: Int32Array;
	/** 1 free, 2 taken, 0 not looked at yet */
	free: Uint8Array;
	/** Reached, in the order in which they were; `at` is how far that has been gone through */
	queue: number[];
	at: number;
}

/** @param reach map units */
export function createField(to: Spot, reach: number, cell: number): Field {
	const half = Math.ceil(reach / cell);
	const size = half * 2 + 1;
	const next = new Int32Array(size * size).fill(-1);
	const middle = half * size + half;
	next[middle] = middle;

	return {to, cell, half, next, free: new Uint8Array(size * size), queue: [middle], at: 0};
}

export const isFieldReady = ({queue, at}: Field): boolean => at >= queue.length;

const placeOf = ({to, cell, half}: Field, index: number): Spot => {
	const size = half * 2 + 1;

	return {x: to.x + (Math.floor(index / size) - half) * cell, z: to.z + (index % size - half) * cell};
};

function squareAt({to, cell, half}: Field, x: number, z: number): number {
	const [i, j] = [Math.round((x - to.x) / cell) + half, Math.round((z - to.z) / cell) + half];
	const size = half * 2 + 1;

	return i < 0 || j < 0 || i >= size || j >= size ? -1 : i * size + j;
}

/** Goes on for so many squares. True when there is nothing left to do */
export function growField(field: Field, squares: number, isFree: (x: number, z: number) => boolean): boolean {
	const {half, next, free, queue} = field;
	const size = half * 2 + 1;
	const look = (index: number): boolean => {
		if (!free[index]) {
			const {x, z} = placeOf(field, index);
			free[index] = isFree(x, z) ? 1 : 2;
		}

		return free[index] === 1;
	};

	for (let n = 0; n < squares && field.at < queue.length; n++) {
		const here = queue[field.at++];
		const [i, j] = [Math.floor(here / size), here % size];

		for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
			const [a, b] = [i + di, j + dj];
			const index = a * size + b;

			// not through the corner between two walls
			if (a < 0 || b < 0 || a >= size || b >= size || next[index] !== -1 || !look(index) ||
				di && dj && !(look(a * size + j) && look(i * size + b))) {
				continue;
			}

			next[index] = here;
			queue.push(index);
		}
	}

	return isFieldReady(field);
}

/** One can get there from here, as far as it is known */
export function isOnField(field: Field, x: number, z: number): boolean {
	const index = squareAt(field, x, z);

	return index !== -1 && field.next[index] !== -1;
}

/** So many squares ahead it is looked whether one can walk straight on */
const Ahead = 8;

/**
 * The next place on the way from here; null where there is none
 * @param isCareful from square to square, for one who got stuck: it cuts no corners
 */
export function followField(field: Field, x: number, z: number, isCareful: boolean = false): Spot | null {
	const start = squareAt(field, x, z);

	if (start === -1) {
		return null;
	}

	// pushed close to a wall: back to the nearest square one can stand on
	if (field.next[start] === -1) {
		const size = field.half * 2 + 1;
		const [beside] = [-size - 1, -size, -size + 1, -1, 1, size - 1, size, size + 1]
			.filter(step => field.next[start + step] >= 0)
			.map(step => placeOf(field, start + step))
			.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));

		return beside ?? null;
	}

	const isFree = (px: number, pz: number): boolean => field.free[squareAt(field, px, pz)] === 1;
	let index = field.next[start];
	let found = placeOf(field, index);

	for (let i = 0; i < (isCareful ? 0 : Ahead) && field.next[index] !== index; i++) {
		index = field.next[index];
		const spot = placeOf(field, index);

		if (!isStraight({x, z}, spot, isFree, field.cell)) {
			break;
		}

		found = spot;
	}

	return found;
}
