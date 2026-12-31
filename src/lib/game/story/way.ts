// The way across a room, past what stands in it, for those who live in the player's house (#1148, W4). Pure numbers.
// 自己寫 屋裡走路：hiding.ts 的 runHome 是躲進家具的整套規則，這裡只要從一點走到另一點

export interface Spot {
	x: number;
	z: number;
}

/** So many places at most are looked at: a room has a few hundred */
const Most = 4000;
const Around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Is everything between the two free, looked at in steps of a third of `cell` */
export function isStraight(from: Spot, to: Spot, isFree: (x: number, z: number) => boolean, cell: number): boolean {
	const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / cell * 3) || 1;

	for (let i = 1; i < steps; i++) {
		if (!isFree(from.x + (to.x - from.x) * i / steps, from.z + (to.z - from.z) * i / steps)) {
			return false;
		}
	}

	return true;
}

/** The corners of a way from one place to the other, the last one included; just the last one when there is none */
export function findWay(from: Spot, to: Spot, isFree: (x: number, z: number) => boolean, cell: number): Spot[] {
	const at = ([i, j]: number[]): Spot => ({x: from.x + i * cell, z: from.z + j * cell});
	const before = new Map<string, number[]>([['0,0', null]]);
	const queue = [[0, 0]];
	let end: number[] = null;

	for (let n = 0; n < queue.length && queue.length < Most; n++) {
		const here = queue[n];
		const {x, z} = at(here);

		if (Math.hypot(x - to.x, z - to.z) < cell) {
			end = here;
			break;
		}

		for (const [di, dj] of Around) {
			const next = [here[0] + di, here[1] + dj];
			const spot = at(next);

			// not through the corner between two things
			if (!before.has(next.join()) && isFree(spot.x, spot.z) && (!di || !dj || isFree(spot.x, z) && isFree(x, spot.z))) {
				before.set(next.join(), here);
				queue.push(next);
			}
		}
	}

	const cells: Spot[] = [];

	for (let here = end; here; here = before.get(here.join())) {
		cells.unshift(at(here));
	}

	if (!end) {
		return [to];
	}

	const way: Spot[] = [];
	let last = from;

	// only where it has to turn
	for (let i = 1; i <= cells.length; i++) {
		const next = i === cells.length ? to : cells[i];

		if (!isStraight(last, next, isFree, cell)) {
			last = cells[i - 1];
			way.push(last);
		}
	}

	return [...way, to];
}

/** The places of a room where somebody can stand, in a grid around its middle */
export function listFree(middle: Spot, reach: number, isFree: (x: number, z: number) => boolean, cell: number): Spot[] {
	const free: Spot[] = [];

	for (let x = middle.x - reach; x <= middle.x + reach; x += cell) {
		for (let z = middle.z - reach; z <= middle.z + reach; z += cell) {
			if (isFree(x, z)) {
				free.push({x, z});
			}
		}
	}

	return free;
}

/** One after the other as far as possible from what is there already: from `taken`, and from each other */
export function spreadOut(free: Spot[], count: number, taken: Spot[]): Spot[] {
	const chosen: Spot[] = [];
	const away = (spot: Spot): number => Math.min(...[...taken, ...chosen].map(({x, z}) => Math.hypot(spot.x - x, spot.z - z)));

	for (let i = 0; i < count && free.length > 0; i++) {
		chosen.push(free.reduce((best, spot) => away(spot) > away(best) ? spot : best));
	}

	return chosen;
}
