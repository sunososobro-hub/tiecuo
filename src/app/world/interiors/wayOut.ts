import {isOnFloor, OpenedBuilding} from "./openBuilding";

// Nothing may shut anybody into a part of a room (#810): asked for every piece of furniture before it is put down

/** As the walking person's (FreeControlsNavigator), metres */
const Body = 0.4;
const Cell = 0.15;
/** A nook smaller than this, square metres, is no place one can have come to */
const Nook = 0.6;
/** So far inside the door one stands, and this near to it counts, metres */
const [Inside, Near] = [0.6, 0.5];

function isNear(x: number, z: number, ring: number[][], reach: number): boolean {
	let isInside = false;

	for (let i = 0; i < ring.length; i++) {
		const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];

		if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) {
			isInside = !isInside;
		}

		const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));

		if (Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) < reach) {
			return true;
		}
	}

	return isInside;
}

/**
 * The floor of a room as a grid of places to stand. The function returned tells, for the furniture given (the corners of
 * each piece, map units), how many square metres of it have no way to the door
 */
export default function createShutInMeter(room: OpenedBuilding, scale: number): (boxes: number[][][]) => number {
	const cell = Cell * scale, body = Body * scale;
	const xs = room.walls.map(w => w.ax), zs = room.walls.map(w => w.az);
	const [x0, z0] = [Math.min(...xs), Math.min(...zs)];
	const wide = Math.ceil((Math.max(...xs) - x0) / cell), deep = Math.ceil((Math.max(...zs) - z0) / cell);
	const middle = (i: number, k: number): [number, number] => [x0 + (i + 0.5) * cell, z0 + (k + 0.5) * cell];
	const floor = new Uint8Array(wide * deep);

	/** Nobody stands near the ring: only the places around it are looked at, a town's biggest house has a hundred thousand (#1104) */
	const block = (places: Uint8Array, ring: number[][]): void => {
		const rx = ring.map(c => c[0]), rz = ring.map(c => c[1]);
		const firstK = Math.max(0, Math.floor((Math.min(...rz) - body - z0) / cell));
		const lastI = Math.min(wide - 1, Math.ceil((Math.max(...rx) + body - x0) / cell));
		const lastK = Math.min(deep - 1, Math.ceil((Math.max(...rz) + body - z0) / cell));

		for (let i = Math.max(0, Math.floor((Math.min(...rx) - body - x0) / cell)); i <= lastI; i++) {
			for (let k = firstK; k <= lastK; k++) {
				if (places[i * deep + k] && isNear(...middle(i, k), ring, body)) {
					places[i * deep + k] = 0;
				}
			}
		}
	};

	for (let i = 0; i < wide; i++) {
		for (let k = 0; k < deep; k++) {
			floor[i * deep + k] = isOnFloor(...middle(i, k), room.floor) ? 1 : 0;
		}
	}

	for (const {ax, az, bx, bz} of room.walls) {
		block(floor, [[ax, az], [bx, bz]]);
	}

	const {door} = room;
	const entry = door && [door.x + door.inX * Inside * scale, door.z + door.inZ * Inside * scale];

	return boxes => {
		if (!entry) {
			return 0;
		}

		const free = floor.slice();

		for (const box of boxes) {
			block(free, box);
		}

		let shut = 0;

		for (let start = 0; start < free.length; start++) {
			if (!free[start]) {
				continue;
			}

			const queue = [start];
			let isAtDoor = false;
			free[start] = 0;

			for (let n = 0; n < queue.length; n++) {
				const at = queue[n], k = at % deep;
				const [x, z] = middle((at - k) / deep, k);
				isAtDoor = isAtDoor || Math.hypot(x - entry[0], z - entry[1]) < Near * scale;

				for (const next of [at - deep, at + deep, k > 0 ? at - 1 : -1, k < deep - 1 ? at + 1 : -1]) {
					if (next >= 0 && next < free.length && free[next]) {
						free[next] = 0;
						queue.push(next);
					}
				}
			}

			const area = queue.length * Cell * Cell;

			if (!isAtDoor && area >= Nook) {
				shut += area;
			}
		}

		return shut;
	};
}
