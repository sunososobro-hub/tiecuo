/**
 * Which water is the sea (#780). The map has one kind of water for the sea, harbours, rivers and ponds, so it goes by
 * shape: water with room for a ship, and what hangs together with it. Basins of harbours are named by the map.
 * Worked out on a coarse raster over the tile and the eight around it: all that counts is within half a kilometer of
 * a place, so that two tiles agree where they meet. Mercator meters in the tile, x to the north and z to the east
 */

/** Cells along one side of a tile */
const Cells = 64;
const Side = Cells * 3;
/** The sea is somewhere this far from land. Meters */
const OpenWater = 100;
/** Water belongs to the sea up to here from the open part of it or from a basin, and then less and less. Meters */
const [Near, Far] = [300, 450];

export type Rings = [x: number, z: number][][];

export const smoothstep = (from: number, to: number, value: number): number => {
	const t = Math.max(0, Math.min(1, (value - from) / (to - from)));

	return t * t * (3 - 2 * t);
};

/** Marks the cells whose middle is inside; holes are rings inside of rings */
export function drawRings(rings: Rings, side: number, cell: number, origin: number, out: Uint8Array): void {
	const crossings: number[][] = Array.from({length: side}, () => []);

	for (const ring of rings) {
		for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
			const [ax, az] = ring[k];
			const [bx, bz] = ring[l];
			const from = Math.max(0, Math.ceil((Math.min(ax, bx) - origin) / cell - 0.5));
			const to = Math.min(side - 1, Math.floor((Math.max(ax, bx) - origin) / cell - 0.5));

			for (let i = from; i <= to; i++) {
				const x = origin + (i + 0.5) * cell;

				if ((ax > x) !== (bx > x)) {
					crossings[i].push(((az + (bz - az) * (x - ax) / (bx - ax)) - origin) / cell - 0.5);
				}
			}
		}
	}

	crossings.forEach((row, i) => {
		row.sort((a, b) => a - b);

		for (let k = 0; k + 1 < row.length; k += 2) {
			for (let j = Math.max(0, Math.ceil(row[k])); j <= Math.min(side - 1, row[k + 1]); j++) {
				out[i * side + j] = 1;
			}
		}
	});
}

/** Steps of 1 and of the root of 2 from the marked cells, through the open ones only. In cells */
export function spread(starts: Uint8Array, isOpen: (cell: number) => boolean, side: number, limit: number): Float32Array {
	const distance = new Float32Array(side * side).fill(Infinity);
	// By distance in steps of a half: nearly in order, and a cell that is reached on a shorter way is taken up again
	const waiting: number[][] = [[]];

	starts.forEach((value, i) => {
		if (value) {
			distance[i] = 0;

			// From the middle of the sea there is nowhere to go
			if (!(starts[i - 1] && starts[i + 1] && starts[i - side] && starts[i + side])) {
				waiting[0].push(i);
			}
		}
	});

	for (let level = 0; level < waiting.length; level++) {
		for (const cell of waiting[level] ?? []) {
			const at = distance[cell];

			if (Math.floor(at * 2) !== level) {
				continue;
			}

			const [i, j] = [Math.floor(cell / side), cell % side];

			for (let u = Math.max(0, i - 1); u <= Math.min(side - 1, i + 1); u++) {
				for (let v = Math.max(0, j - 1); v <= Math.min(side - 1, j + 1); v++) {
					const next = u * side + v;
					const reached = at + (u !== i && v !== j ? Math.SQRT2 : 1);

					if (reached < distance[next] && reached <= limit && isOpen(next)) {
						distance[next] = reached;
						(waiting[Math.floor(reached * 2)] ??= []).push(next);
					}
				}
			}
		}
	}

	return distance;
}

/** From every cell to the nearest marked one, in two sweeps */
export function getDistances(marked: Uint8Array, side: number): Float32Array {
	const distance = Float32Array.from(marked, value => value ? 0 : Infinity);
	const sweep = (at: (i: number) => number, sign: number): void => {
		for (let u = 0; u < side; u++) {
			for (let v = 0; v < side; v++) {
				const cell = at(u) * side + at(v);

				if (u > 0) {
					distance[cell] = Math.min(distance[cell], distance[cell - sign * side] + 1);

					if (v > 0) {
						distance[cell] = Math.min(distance[cell], distance[cell - sign * (side + 1)] + Math.SQRT2);
					}

					if (v < side - 1) {
						distance[cell] = Math.min(distance[cell], distance[cell - sign * (side - 1)] + Math.SQRT2);
					}
				}

				if (v > 0) {
					distance[cell] = Math.min(distance[cell], distance[cell - sign] + 1);
				}
			}
		}
	};

	sweep(i => i, 1);
	sweep(i => side - 1 - i, -1);

	return distance;
}

export default class SeaShare {
	private readonly cell: number;
	private readonly open: Float32Array;
	private readonly basin: Float32Array;
	public readonly isEmpty: boolean;

	/** @param water of this tile and those around it, as far as it is known; over each other or not. basins: the same */
	public constructor(water: Rings, basins: Rings, private readonly size: number, scale: number) {
		this.cell = size / Cells;

		const wet = new Uint8Array(Side * Side);
		const named = new Uint8Array(Side * Side);

		drawRings(water, Side, this.cell, -size, wet);
		drawRings(basins, Side, this.cell, -size, named);

		const metersPerCell = this.cell / scale;
		const dry = wet.map(value => value ? 0 : 1);
		const toLand = getDistances(dry, Side);
		const wide = wet.map((value, i) => value && toLand[i] * metersPerCell > OpenWater ? 1 : 0);

		named.forEach((value, i) => named[i] = value && wet[i] ? 1 : 0);
		this.isEmpty = !wide.includes(1) && !named.includes(1);

		const toShare = (starts: Uint8Array): Float32Array => {
			const far = spread(starts, i => wet[i] === 1, Side, Far / metersPerCell + 1);
			const shares = far.map(distance => 1 - smoothstep(Near, Far, distance * metersPerCell));

			return this.spill(shares, wet);
		};

		this.open = toShare(wide);
		this.basin = toShare(named);
	}

	/** The banks have what the water beside them has: the shore runs between the middles of the cells */
	private spill(shares: Float32Array, wet: Uint8Array): Float32Array {
		let [from, known] = [shares, Uint8Array.from(wet)];

		for (let round = 0; round < 8; round++) {
			const [next, nextKnown] = [from.slice(), known.slice()];

			for (let i = 1; i < Side - 1; i++) {
				for (let j = 1; j < Side - 1; j++) {
					const at = i * Side + j;

					if (known[at]) {
						continue;
					}

					for (const by of [-Side - 1, -Side, -Side + 1, -1, 1, Side - 1, Side, Side + 1]) {
						if (known[at + by]) {
							next[at] = Math.max(next[at], from[at + by]);
							nextKnown[at] = 1;
						}
					}
				}
			}

			[from, known] = [next, nextKnown];
		}

		return from;
	}

	/** 0 to 1. open: hangs together with wide water, basin: with a basin of the map */
	public getAt(x: number, z: number): {open: number; basin: number} {
		const [u, v] = [x, z].map(value => Math.max(0, Math.min(Side - 1.001, (value + this.size) / this.cell - 0.5)));
		const [i, j] = [Math.floor(u), Math.floor(v)];
		const read = (values: Float32Array): number =>
			(values[i * Side + j] * (j + 1 - v) + values[i * Side + j + 1] * (v - j)) * (i + 1 - u) +
			(values[(i + 1) * Side + j] * (j + 1 - v) + values[(i + 1) * Side + j + 1] * (v - j)) * (u - i);

		return {open: read(this.open), basin: read(this.basin)};
	}
}
