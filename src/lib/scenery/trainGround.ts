// What the scenery train (#1163) wants of the ground: the two tracks beside the path of line.json, and the cuttings before
// the mouths of its tunnels. Meters north and east of the line's origin. No map and no picture here: the workers use it too

/** Meters of a square of the lookup */
const Cell = 50;

export interface Beside {
	/** Meters along the line, and to the right of its path */
	d: number;
	right: number;
	/** The way the line runs there, length 1 */
	north: number;
	east: number;
}

export interface CuttingRules {
	/** Meters the floor lies under the rail of the path */
	depth: number;
	/** Rise per meter of the banks: steep, they take little land from what stands beside */
	slope: number;
	/** Meters before a mouth that are cut at most */
	most: number;
}

/** Meters the two tracks take to the left and to the right of the path, which is the track to 淡水 */
export type Corridor = [left: number, right: number];

/** The path of a line, rows of d, north, east, found from any place beside it */
export class Alignment {
	private readonly cells: Map<string, number[]> = new Map();

	/** @param reach meters beside the path beyond which nothing is found */
	public constructor(private readonly path: number[][], private readonly reach: number) {
		for (let i = 0; i + 1 < path.length; i++) {
			const [[, ax, az], [, bx, bz]] = [path[i], path[i + 1]];

			for (let x = Math.floor((Math.min(ax, bx) - reach) / Cell); x <= Math.floor((Math.max(ax, bx) + reach) / Cell); x++) {
				for (let z = Math.floor((Math.min(az, bz) - reach) / Cell); z <= Math.floor((Math.max(az, bz) + reach) / Cell); z++) {
					const key = `${x},${z}`;

					if (!this.cells.has(key)) {
						this.cells.set(key, []);
					}

					this.cells.get(key).push(i);
				}
			}
		}
	}

	/** The nearest place of the path, or null: too far, or past one of its ends */
	public find(x: number, z: number): Beside | null {
		let best: Beside = null;
		let gap = this.reach;

		for (const i of this.cells.get(`${Math.floor(x / Cell)},${Math.floor(z / Cell)}`) ?? []) {
			const [[from, ax, az], [to, bx, bz]] = [this.path[i], this.path[i + 1]];
			const length = Math.hypot(bx - ax, bz - az) || 1;
			const [north, east] = [(bx - ax) / length, (bz - az) / length];
			const along = (x - ax) * north + (z - az) * east;
			const share = Math.max(0, Math.min(1, along / length));
			const away = Math.hypot(x - ax - (bx - ax) * share, z - az - (bz - az) * share);
			const isPastEnd = i === 0 && along < 0 || i === this.path.length - 2 && along > length;

			if (away < gap && !isPastEnd) {
				gap = away;
				best = {d: from + (to - from) * share, right: (z - az) * north - (x - ax) * east, north, east};
			}
		}

		return best;
	}
}

/** Is it within the tracks, `extra` meters wider on both sides */
export const isInCorridor = ({right}: Beside, [left, most]: Corridor, extra: number = 0): boolean =>
	right >= -(left + extra) && right <= most + extra;

/** The land before one mouth of a tunnel, cut down to under the rail */
export default class Cutting {
	/** North and east, from and to */
	public readonly box: [x0: number, z0: number, x1: number, z1: number];
	private readonly alignment: Alignment;

	/**
	 * @param path d, north, east of the line from a little before `open` to a little past the mouth
	 * @param mouth d of the mouth of the tunnel
	 * @param open d where the cutting ends in the open
	 * @param floorAt height of its floor at d
	 */
	public constructor(
		path: number[][], public readonly mouth: number, public readonly open: number,
		public readonly floorAt: (d: number) => number, private readonly corridor: Corridor, private readonly rules: CuttingRules
	) {
		const reach = Math.max(...corridor) + 50;
		const [xs, zs] = [1, 2].map(k => path.map(row => row[k]));

		this.alignment = new Alignment(path, reach);
		this.box = [Math.min(...xs) - reach, Math.min(...zs) - reach, Math.max(...xs) + reach, Math.max(...zs) + reach];
	}

	/**
	 * The ground at (x, z) is no higher than this; Infinity where it stays. `grid`: meters between the corners the ground
	 * is drawn with, by so much floor and hole are wider, or a square would lift the ground between two corners onto the track
	 */
	public top(x: number, z: number, grid: number): number {
		const at = this.alignment.find(x, z);
		const margin = grid * 1.5;

		if (!at) {
			return Infinity;
		}

		// into the tunnel only as far as the squares need: the hill over it stays
		const way = Math.sign(this.mouth - this.open);

		if ((at.d - this.mouth) * way > margin || (at.d - this.open) * way < 0) {
			return Infinity;
		}

		const [left, right] = this.corridor;
		const outside = Math.max(0, -at.right - left - margin, at.right - right - margin);

		// the track may climb or fall along a square: the lowest of it
		const floor = Math.min(this.floorAt(at.d - margin), this.floorAt(at.d), this.floorAt(at.d + margin));

		return floor + outside * this.rules.slope;
	}
}
