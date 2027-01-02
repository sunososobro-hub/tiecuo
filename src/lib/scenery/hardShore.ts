// What waves strike and fly up at (#1400): quays and breakwaters, heaps of tetrapods, rock, and the walls against the sea. Here is where
// that is, for partmoor's `seaspray`; the water itself runs against shoreLand.ts. Map units (Mercator meters), x to the north and z to the east

export type HardKind = 'wall' | 'armour' | 'rock';

/** A piece of a breakwater's heap, from above */
export interface ArmourBlock {
	x: number;
	z: number;
	radius: number;
	/** Above the still sea */
	top: number;
}

/** Water is on the side of (az - bz, bx - ax) */
export interface HardFace {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	kind: HardKind;
	/** Above the still sea */
	top: number;
}

/** A wave that runs along a wall strikes it a bit as well: the sine of the angle between the two */
const LeastFacing = -0.1;

/** A piece is steep at its side and round on top. Of its height that stands in the way of the water */
const BlockHeight = 2.2;

/** Of the blocks by where they are: how high they stand at a place, -Infinity where none is */
export class ArmourHeap {
	private readonly buckets: Map<string, ArmourBlock[]> = new Map();

	public constructor(blocks: ArmourBlock[], private readonly cell: number = 4) {
		for (const block of blocks) {
			const {x, z, radius} = block;

			for (let i = Math.floor((x - radius) / cell); i <= Math.floor((x + radius) / cell); i++) {
				for (let j = Math.floor((z - radius) / cell); j <= Math.floor((z + radius) / cell); j++) {
					const key = `${i},${j}`;

					this.buckets.has(key) ? this.buckets.get(key).push(block) : this.buckets.set(key, [block]);
				}
			}
		}
	}

	public get isEmpty(): boolean {
		return this.buckets.size === 0;
	}

	public getTop(x: number, z: number): number {
		let top = -Infinity;

		for (const block of this.buckets.get(`${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`) ?? []) {
			const away = Math.hypot(x - block.x, z - block.z) / block.radius;

			if (away < 1) {
				top = Math.max(top, block.top - BlockHeight * away ** 4);
			}
		}

		return top;
	}
}

/**
 * The lines along which `field` is 0 between the middles of its cells, as pieces with the side above 0 where the water of a `HardFace` is.
 * @param at of the middle of the first cell
 */
export function getEdgeLines(field: Float32Array, side: number, cell: number, at: [number, number]): [ax: number, az: number, bx: number, bz: number][] {
	const lines: [number, number, number, number][] = [];

	for (let i = 0; i < side - 1; i++) {
		for (let j = 0; j < side - 1; j++) {
			const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
			const values = corners.map(([u, v]) => field[u * side + v]);
			const ends: [number, number][] = [];

			for (let k = 0; k < 4; k++) {
				const next = (k + 1) % 4;

				if (values[k] > 0 !== values[next] > 0) {
					const t = values[k] / (values[k] - values[next]);

					ends.push([corners[k][0] + (corners[next][0] - corners[k][0]) * t, corners[k][1] + (corners[next][1] - corners[k][1]) * t]);
				}
			}

			for (let k = 0; k + 1 < ends.length; k += 2) {
				const [[ax, az], [bx, bz]] = [ends[k], ends[k + 1]];

				if (Math.hypot(bx - ax, bz - az) < 0.01) {
					continue;
				}

				const wet = values.indexOf(Math.max(...values));
				// where the water is from the middle of the piece
				const [wx, wz] = [corners[wet][0] - (ax + bx) / 2, corners[wet][1] - (az + bz) / 2];
				const isRight = (az - bz) * wx + (bx - ax) * wz > 0;
				const [from, to] = isRight ? [ends[k], ends[k + 1]] : [ends[k + 1], ends[k]];

				lines.push([at[0] + from[0] * cell, at[1] + from[1] * cell, at[0] + to[0] * cell, at[1] + to[1] * cell]);
			}
		}
	}

	return lines;
}

/** Of these those that waves running along `way` (x, z, one long) can strike. Behind a breakwater the water only rocks to and fro */
export const getStruckFaces = (faces: HardFace[], [x, z]: readonly number[], least: number = LeastFacing): HardFace[] => faces.filter(({ax, az, bx, bz}) =>
	-((az - bz) * x + (bx - ax) * z) >= least * Math.hypot(bx - ax, bz - az));

/** What is known of a place for `isOpenWater` */
type IsSea = (x: number, z: number) => boolean;

/** Ways out that are looked along, and so many of them have to be open: a harbour is open at its mouth only */
const Ways = 16;
const LeastWays = 4;
const WayStep = 8;

/** Whether waves get to a place: there is open sea for `reach` in a quarter of all directions. What is nearer than `from` does not count */
export function isOpenWater(x: number, z: number, isSea: IsSea, from: number, reach: number): boolean {
	let open = 0;

	for (let n = 0; n < Ways && open < LeastWays; n++) {
		const [dx, dz] = [Math.cos(n / Ways * 2 * Math.PI), Math.sin(n / Ways * 2 * Math.PI)];
		let isClear = true;

		for (let away = from; isClear && away <= reach; away += WayStep) {
			isClear = isSea(x + dx * away, z + dz * away);
		}

		open += +isClear;
	}

	return open >= LeastWays;
}
