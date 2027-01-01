// What stands on a tile, by cells seen from above. A town tile has some hundred thousand triangles: they are only sorted
// into cells where somebody asks (#617). All at once took 200 to 500 ms, in the middle of walking

const CellSize = 8;
/** Things wait in blocks of this many cells a side until one of their cells is asked for */
const BlockShift = 2;
/** So many triangles are looked at together, that a big building does not come all at once either */
const ChunkTriangles = 128;

export interface Wall {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	bottom: number;
	top: number;
	/** For doors and shutters, which are not always in the way */
	isThere?: () => boolean;
	/** A thing that can be taken away: its place in the instance buffer of its tile */
	thing?: {buffer: Float32Array; at: number};
	/** The building of the map it belongs to: hidden ones are drawn in another tile, or hollow */
	owner?: number;
	/** A side of a piece of furniture */
	isFurniture?: boolean;
	/** Only in the way of feet between these heights */
	from?: number;
	to?: number;
	/**
	 * The outside of a townhouse made of parts: its key. Houses in a row overlap a little, and inside one house the
	 * outside of the next is neither seen nor felt
	 */
	outside?: string;
}

/** A triangle seen from above, with the height of each corner, and the building it belongs to */
export type Roof = [number, number, number, number, number, number, number, number, number, number?];

interface Waiting {
	isSorted: boolean;
	sort: () => void;
}

const getKey = (i: number, j: number): number => i * 100000 + j;

function push<T>(map: Map<number, T[]>, key: number, item: T): void {
	const list = map.get(key);

	if (list) {
		list.push(item);
	} else {
		map.set(key, [item]);
	}
}

/** Of every chunk that starts at this corner and those after it: minX, minZ, maxX, maxZ. The corners of a mesh never change */
const knownBoxes: WeakMap<ArrayLike<number> & object, Map<number, Float32Array>> = new WeakMap();

/** The boxes around the chunks of these vertices. Worked out once: going through a whole town tile takes a phone 20 to 40 ms (#711) */
export function getChunkBoxes(positions: ArrayLike<number> & object, start: number, end: number): Float32Array {
	let known = knownBoxes.get(positions);

	if (!known) {
		knownBoxes.set(positions, known = new Map());
	}

	const count = Math.ceil(Math.max(0, Math.floor((end - start) / 3)) / ChunkTriangles);
	const old = known.get(start);

	if (old?.length === count * 4) {
		return old;
	}

	const boxes = new Float32Array(count * 4);

	for (let chunk = 0; chunk < count; chunk++) {
		const from = (start + chunk * ChunkTriangles * 3) * 3;
		const to = Math.min(from + ChunkTriangles * 9, end * 3);
		let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;

		for (let i = from; i < to; i += 3) {
			const x = positions[i], z = positions[i + 2];

			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (z < minZ) minZ = z;
			if (z > maxZ) maxZ = z;
		}

		boxes.set([minX, minZ, maxX, maxZ], chunk * 4);
	}

	known.set(start, boxes);

	return boxes;
}

export const toCell = (at: number): number => Math.floor(at / CellSize);

function getCells({ax, az, bx, bz}: Wall): number[] {
	const keys: number[] = [];
	const lastI = toCell(Math.max(ax, bx));
	const lastJ = toCell(Math.max(az, bz));

	for (let i = toCell(Math.min(ax, bx)); i <= lastI; i++) {
		for (let j = toCell(Math.min(az, bz)); j <= lastJ; j++) {
			keys.push(getKey(i, j));
		}
	}

	return keys;
}

export default class CollisionGrid {
	private readonly walls: Map<number, Wall[]> = new Map();
	private readonly roofs: Map<number, Roof[]> = new Map();
	private readonly groups: Map<object, Wall[]> = new Map();
	/** By block */
	private readonly waiting: Map<number, Waiting[]> = new Map();

	/** @param isHidden whether a building of the map is not solid here just now */
	public constructor(public readonly isHidden: (owner: number) => boolean) {
	}

	/** What has walls or roofs within the box, sorted in when it is first asked for */
	public addLater(minX: number, minZ: number, maxX: number, maxZ: number, sort: () => void): void {
		const waiting: Waiting = {isSorted: false, sort};

		for (let i = toCell(minX) >> BlockShift; i <= toCell(maxX) >> BlockShift; i++) {
			for (let j = toCell(minZ) >> BlockShift; j <= toCell(maxZ) >> BlockShift; j++) {
				push(this.waiting, getKey(i, j), waiting);
			}
		}
	}

	private sortBlock(i: number, j: number): void {
		const key = getKey(i >> BlockShift, j >> BlockShift);
		const waiting = this.waiting.get(key);

		if (!waiting) {
			return;
		}

		this.waiting.delete(key);

		for (const one of waiting) {
			if (!one.isSorted) {
				one.isSorted = true;
				one.sort();
			}
		}
	}

	public getWalls(i: number, j: number): Wall[] | undefined {
		this.sortBlock(i, j);

		return this.walls.get(getKey(i, j));
	}

	public getRoofs(i: number, j: number): Roof[] | undefined {
		this.sortBlock(i, j);

		return this.roofs.get(getKey(i, j));
	}

	public addWall(wall: Wall): void {
		getCells(wall).forEach(key => push(this.walls, key, wall));
	}

	/** Walls that come and go together: everything added under this key goes with `removeWalls` */
	public addWalls(key: object, walls: Wall[]): void {
		this.groups.set(key, [...this.groups.get(key) ?? [], ...walls]);
		walls.forEach(wall => this.addWall(wall));
	}

	public removeWalls(key: object): void {
		const gone = new Set(this.groups.get(key));

		for (const cell of new Set(Array.from(gone).flatMap(wall => getCells(wall)))) {
			const left = this.walls.get(cell)?.filter(wall => !gone.has(wall)) ?? [];

			if (left.length) {
				this.walls.set(cell, left);
			} else {
				this.walls.delete(cell);
			}
		}

		this.groups.delete(key);
	}

	public addRoof(roof: Roof): void {
		const [ax, , az, bx, , bz, cx, , cz] = roof;
		const lastI = toCell(Math.max(ax, bx, cx));
		const lastJ = toCell(Math.max(az, bz, cz));

		for (let i = toCell(Math.min(ax, bx, cx)); i <= lastI; i++) {
			for (let j = toCell(Math.min(az, bz, cz)); j <= lastJ; j++) {
				push(this.roofs, getKey(i, j), roof);
			}
		}
	}

	/** The nine numbers from `at` on */
	public addTriangle(p: ArrayLike<number>, at: number = 0, owner?: number): void {
		const ax = p[at], ay = p[at + 1], az = p[at + 2];
		const bx = p[at + 3], by = p[at + 4], bz = p[at + 5];
		const cx = p[at + 6], cy = p[at + 7], cz = p[at + 8];
		const ux = bx - ax, uy = by - ay, uz = bz - az;
		const vx = cx - ax, vy = cy - ay, vz = cz - az;
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
		const length = Math.hypot(nx, ny, nz);

		if (length === 0) {
			return;
		}

		if (Math.abs(ny) / length > 0.2) {
			this.addRoof([ax, ay, az, bx, by, bz, cx, cy, cz, owner]);
			return;
		}

		// An upright triangle is a line seen from above: its longest edge
		const ab = Math.hypot(ux, uz), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(vx, vz);
		const bottom = Math.min(ay, by, cy);
		const top = Math.max(ay, by, cy);

		if (ab >= bc && ab >= ca) {
			this.addWall({ax, az, bx, bz, bottom, top, owner});
		} else if (bc >= ca) {
			this.addWall({ax: bx, az: bz, bx: cx, bz: cz, bottom, top, owner});
		} else {
			this.addWall({ax: cx, az: cz, bx: ax, bz: az, bottom, top, owner});
		}
	}

	/** The triangles of these vertices, three numbers each, a few at a time */
	public addTrianglesLater(positions: ArrayLike<number> & object, start: number, end: number, owner?: number): void {
		const boxes = getChunkBoxes(positions, start, end);

		for (let box = 0; box < boxes.length; box += 4) {
			const from = (start + box / 4 * ChunkTriangles * 3) * 3;
			const to = Math.min(from + ChunkTriangles * 9, end * 3);

			this.addLater(boxes[box], boxes[box + 1], boxes[box + 2], boxes[box + 3], () => {
				for (let i = from; i + 9 <= to; i += 9) {
					this.addTriangle(positions, i, owner);
				}
			});
		}
	}
}
