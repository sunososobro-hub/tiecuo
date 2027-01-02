// The land where the waves come ashore (#1400): how high it is on both sides of the water's edge, around one place. The map knows only
// flat ground below the sea; here it goes down from the edge, by the way to the land. The ground is drawn by it (three/surfPlace.ts) and
// the surf runs over it (three/surf.ts). Map units (Mercator meters), x to the north and z to the east, on the corners of the finest
// squares of the ground, counted from Mercator 0

import {CellSize, LevelSquares} from "~/lib/earthworks/grid";
import getMapmoor from "~/lib/mapmoor";
import {ArmourBlock, ArmourHeap, getEdgeLines, HardFace} from "~/lib/scenery/hardShore";
import {getSeaDepth} from "~/lib/scenery/sea";

/** Of the finest squares of the ground */
export const ShoreCell = CellSize / LevelSquares[0];
/** Squares along one side */
export const ShoreSquares = 80;
const Corners = ShoreSquares + 1;
/** What is water is asked twice in a square each way: as fine as the map of the water of a tile */
const Fine = 2;
const FineSide = ShoreSquares * Fine;
const FineCell = ShoreCell / Fine;
const RowsAtOnce = 20;

export interface ShoreRules {
	/** Meters from the land and meters of water there, in pairs */
	bed: number[][];
	/** Meters to a quay, a breakwater, a harbour or a river from which there is no surf, and from which there is all of it */
	calm: [none: number, all: number];
	/**
	 * Meters behind the water's edge and meters above the sea, in pairs. Many shores of the map are flat: waves run up as if the land rose
	 * at least so, or they would flood it
	 */
	rise: number[][];
	/** Meters behind the water's edge no wave gets past */
	runUp: number;
	/** The same as `bed` in front of a wall with open sea before it, and as `bed` and `rise` by rock: waves come close before they break, and strike it */
	wallBed: number[][];
	rockBed: number[][];
	rockRise: number[][];
}

export interface ShoreAround {
	/** True: the sea. False: land. Null: other water, or nobody knows. Both as the map draws them */
	isSea(x: number, z: number): boolean | null;
	/** Water below a wall */
	isBelowWall(x: number, z: number): boolean;
	/** Of the ground as it is drawn, map units */
	getLand(x: number, z: number): number;
	/** Nothing flies into one either */
	isHouse?(x: number, z: number): boolean;
	/** What stops the water: a road, paving. Only asked on land near the sea */
	isHard(x: number, z: number): boolean;
	/** Walls that are only drawn: x, z, x, z of each */
	walls: number[][];
	/** Of the bottom of the sea where it is known, below 0; else null */
	getFloor(x: number, z: number): number | null;
	/** Map units in a meter */
	scale: number;
	/** Whether waves get to water below a wall. None does in a harbour */
	isOpen?(x: number, z: number): boolean;
	/** Whether the land there is rock */
	isRock?(x: number, z: number): boolean;
	/** Tetrapods and what lies between them */
	armour?: ArmourBlock[];
	/** Walls against the sea: x, z, x, z along the foot, and how high the top is */
	seaWalls?: number[][];
}

export interface ShoreLand {
	/** Number of the first corner. Both are even: the diagonals of the squares turn with them */
	x: number;
	z: number;
	/** x in rows. Ground as it is to be drawn, above the still sea */
	ground: Float32Array;
	/** What the waves run over instead: on flat land it is higher, and the water has to be drawn so much lower */
	beach: Float32Array;
	/** How far `ground` is below what is drawn without it */
	room: Float32Array;
	/** 0 to 1: how much surf there may be */
	share: Float32Array;
	/** Per half square, 1: nothing runs over it. 2: nor over this, a wall the water stands at, whose face is where `edge` is 0. 3: a house */
	hard: Uint8Array;
	/** Per half square, map units: from the water's edge, above 0 out on the water, without its steps */
	edge: Float32Array;
	heap: ArmourHeap;
	/** As `edge`, from that of what stands out of the water of the heap. Null without one */
	heapEdge: Float32Array | null;
	/** What water flies up at */
	faces: HardFace[];
	/** There is a shore with surf */
	hasBeach: boolean;
	/** 1 at the corners around a wall: only the ground itself goes down there, not what lies on it */
	quay: Uint8Array;
}

/** So deep the surf leaves the water to the sea */
const Deep = -40;
/** Above the ground, map units */
const WallHeight = 3;
const HouseHeight = 30;
/** Houses farther from the sea than that no spray gets to, meters */
const HouseReach = 30;
/** The flat ground below the sea lies so deep in the tiles, meters: `BedDepth` of mapmoor's coast */
const LeastDepth = 0.15;
const Unreached = 1e6;
/** So near to a wall, a rock or a heap the bed is that of `wallBed` and `rockBed`, and so far away it is not. Map units */
const ByWall = [3, 16];
const ByRock = [4, 14];
/** Land so near to the water below a wall is behind that wall */
const BehindWall = 8;
/** The water goes on so far behind the face, which covers its end */
const Inset = 0.5;
/** A wall against the sea that stands farther from the water is none the waves get to */
const WallReach = 4;
/** Above the sea: a block that is lower is not in the way */
const Emerged = 0.4;
/** Map units in from the edge of a heap, and above the sea: blocks let the water through, but behind the first ones a wave comes to a stop. Farther in the water stands between them */
const HeapRidge = [[-0.3, -2], [0.2, -0.6], [1, 1.3], [2.2, 1.3], [3, -2]];

const smoothstep = (a: number, b: number, x: number): number => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));

	return t * t * (3 - 2 * t);
};

/** Of every cell to the nearest one that `isTarget`, in cells (Felzenszwalb and Huttenlocher, row by row and then column by column) */
function* getDistances(isTarget: (i: number) => boolean, side: number): Generator<void, Float32Array> {
	const field = new Float32Array(side * side);
	const line = new Float64Array(side);
	const at = new Int32Array(side);
	const from = new Float64Array(side + 1);

	for (let i = 0; i < field.length; i++) {
		field[i] = isTarget(i) ? 0 : Unreached;
	}

	for (const [start, step] of [[1, side], [side, 1]]) {
		for (let n = 0; n < side; n++) {
			for (let i = 0; i < side; i++) {
				line[i] = field[n * start + i * step];
			}

			let last = 0;

			at[0] = 0;
			from[0] = -Infinity;
			from[1] = Infinity;

			for (let i = 1; i < side; i++) {
				let meet = 0;

				for (;;) {
					const j = at[last];

					meet = (line[i] + i * i - line[j] - j * j) / (2 * (i - j));

					if (meet > from[last]) {
						break;
					}

					last--;
				}

				last++;
				at[last] = i;
				from[last] = meet;
				from[last + 1] = Infinity;
			}

			for (let i = 0, k = 0; i < side; i++) {
				while (from[k + 1] < i) {
					k++;
				}

				field[n * start + i * step] = (i - at[k]) ** 2 + line[at[k]];
			}
		}

		yield;
	}

	return field.map(Math.sqrt);
}

/** A step of the work for each `yield` */
export function* workShoreLand(center: {x: number; z: number}, around: ShoreAround, rules: ShoreRules): Generator<void, ShoreLand> {
	const {scale} = around;
	const [x0, z0] = [center.x, center.z].map(v => Math.round(v / ShoreCell / 2) * 2 - ShoreSquares / 2);
	const placeOf = (i: number, j: number): [number, number] => [x0 * ShoreCell + (i + 0.5) * FineCell, z0 * ShoreCell + (j + 0.5) * FineCell];
	const wet = new Uint8Array(FineSide ** 2);
	const calm = new Uint8Array(FineSide ** 2);
	/** Water below a wall that waves get to */
	const wall = new Uint8Array(FineSide ** 2);
	// those below the water would break the waves before they get to the others
	const heap = new ArmourHeap((around.armour ?? []).filter(({top}) => top > Emerged * scale));

	for (let i = 0; i < FineSide; i++) {
		for (let j = 0; j < FineSide; j++) {
			const [x, z] = placeOf(i, j);
			const isSea = around.isSea(x, z);

			wet[i * FineSide + j] = isSea === true ? 1 : 0;

			const isBelowWall = isSea && around.isBelowWall(x, z);
			const isOpen = isBelowWall && (around.isOpen?.(x, z) ?? false);

			wall[i * FineSide + j] = isOpen ? 1 : 0;
			calm[i * FineSide + j] = isSea === null || isBelowWall && !isOpen ? 1 : 0;
		}

		if (i % RowsAtOnce === RowsAtOnce - 1) {
			yield;
		}
	}

	const toLand = yield* getDistances(i => wet[i] === 0, FineSide);
	const toSea = yield* getDistances(i => wet[i] === 1, FineSide);
	const toCalm = yield* getDistances(i => calm[i] === 1, FineSide);
	const toWall = yield* getDistances(i => wall[i] === 1, FineSide);
	const rock = new Uint8Array(FineSide ** 2);

	for (let i = 0; around.isRock && i < FineSide; i++) {
		for (let j = 0; j < FineSide; j++) {
			const at = i * FineSide + j;

			rock[at] = !wet[at] && !calm[at] && toSea[at] * FineCell < ByRock[1] && around.isRock(...placeOf(i, j)) ? 1 : 0;
		}

		if (i % RowsAtOnce === RowsAtOnce - 1) {
			yield;
		}
	}

	const toRock = yield* getDistances(i => rock[i] === 1, FineSide);
	/** Map units from the water's edge, above 0 out on the water */
	const out = new Float32Array(FineSide ** 2);

	for (let i = 0; i < out.length; i++) {
		out[i] = (wet[i] ? toLand[i] - 0.5 : 0.5 - toSea[i]) * FineCell;
	}

	yield;

	/** The mean of the cells around a corner: the edge comes in steps */
	const readCorner = (field: Float32Array, i: number, j: number): number => {
		let sum = 0;
		let count = 0;

		for (let u = Math.max(0, i * Fine - Fine); u < Math.min(FineSide, i * Fine + Fine); u++) {
			for (let v = Math.max(0, j * Fine - Fine); v < Math.min(FineSide, j * Fine + Fine); v++) {
				sum += field[u * FineSide + v];
				count++;
			}
		}

		return sum / count;
	};

	const [ground, beach, room, share] = [0, 1, 2, 3].map(() => new Float32Array(Corners ** 2));
	const quay = new Uint8Array(Corners ** 2);
	let hasBeach = false;

	for (let i = 0; i < Corners; i++) {
		for (let j = 0; j < Corners; j++) {
			const at = i * Corners + j;
			const [x, z] = [(x0 + i) * ShoreCell, (z0 + j) * ShoreCell];
			const way = readCorner(out, i, j);
			const land = around.getLand(x, z);
			const toWallHere = readCorner(toWall, i, j) * FineCell;
			const byWall = 1 - smoothstep(ByWall[0], ByWall[1], toWallHere);
			const byRock = (1 - smoothstep(ByRock[0], ByRock[1], readCorner(toRock, i, j) * FineCell)) * (1 - byWall);
			const mixed = (soft: number[][], steep: number[][], away: number): number => getSeaDepth(away, soft) * (1 - byRock) + getSeaDepth(away, steep) * byRock;

			share[at] = smoothstep(rules.calm[0], rules.calm[1], readCorner(toCalm, i, j) * FineCell / scale);

			if (way > 0) {
				const floor = around.getFloor(x, z);
				const slope = mixed(rules.bed, rules.rockBed, way / scale) * (1 - byWall) + getSeaDepth(Math.min(way, toWallHere) / scale, rules.wallBed) * byWall;
				const depth = Math.max(floor !== null && floor < 0 ? -floor : slope * scale, byWall * rules.wallBed[0][1] * scale);

				ground[at] = Math.min(land, -Math.max(depth, LeastDepth * scale));
				room[at] = land - ground[at];
				hasBeach ||= share[at] > 0.5 && way < ShoreCell * 2;
			} else {
				ground[at] = land;
			}

			// the water goes on a bit below the edge of a quay, which hides where it ends
			const isQuay = way <= 0 && toWallHere < ShoreCell * 1.5;

			beach[at] = way > 0 ? ground[at] : isQuay ? -rules.wallBed[0][1] * scale : Math.max(land, mixed(rules.rise, rules.rockRise, -way / scale) * scale);
			quay[at] = isQuay || way > 0 && toWallHere < ShoreCell * 1.5 ? 1 : 0;
		}

		if (i % RowsAtOnce === RowsAtOnce - 1) {
			yield;
		}
	}

	// a heap far out in the sea is a shore too
	hasBeach ||= (around.armour ?? []).some(({x, z, top}) => {
		const [i, j] = [Math.round(x / ShoreCell) - x0, Math.round(z / ShoreCell) - z0];

		return top > Emerged * scale && i >= 0 && j >= 0 && i < Corners && j < Corners && share[i * Corners + j] > 0.5;
	});

	const hard = new Uint8Array(FineSide ** 2);

	for (let i = 0; i < FineSide; i++) {
		for (let j = 0; j < FineSide; j++) {
			const at = i * FineSide + j;
			const inland = -out[at] / scale;

			// nobody is asked about the land far behind, which has no end
			hard[at] = wet[at] !== 0 ? 0 : inland < HouseReach && around.isHouse?.(...placeOf(i, j)) ? 3 : toWall[at] * FineCell < BehindWall ? 2 : inland > rules.runUp || around.isHard(...placeOf(i, j)) ? 1 : 0;
		}

		if (i % 4 === 3) {
			yield;
		}
	}

	for (const [ax, az, bx, bz] of [...around.walls, ...around.seaWalls ?? []]) {
		const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (FineCell / 2)) || 1;

		for (let n = 0; n <= steps; n++) {
			const i = Math.floor((ax + (bx - ax) * n / steps - x0 * ShoreCell) / FineCell);
			const j = Math.floor((az + (bz - az) * n / steps - z0 * ShoreCell) / FineCell);

			if (i >= 0 && j >= 0 && i < FineSide && j < FineSide && hard[i * FineSide + j] === 0) {
				hard[i * FineSide + j] = 1;
			}
		}
	}

	yield;

	const edge = smooth(out);
	const faces: HardFace[] = [];
	const first = placeOf(0, 0);
	const readCell = (field: ArrayLike<number>, x: number, z: number): number => {
		const [i, j] = [Math.round((x - first[0]) / FineCell), Math.round((z - first[1]) / FineCell)];

		return i >= 0 && j >= 0 && i < FineSide && j < FineSide ? field[i * FineSide + j] : NaN;
	};
	/** A place so far out on the water from the middle of a piece */
	const getBefore = ([ax, az, bx, bz]: number[], away: number): [number, number] => {
		const length = Math.hypot(bx - ax, bz - az) || 1;

		return [(ax + bx) / 2 + (az - bz) / length * away, (az + bz) / 2 + (bx - ax) / length * away];
	};
	const isWet = (place: [number, number]): boolean => readCell(wet, ...place) === 1 && readCell(calm, ...place) === 0;
	const isHeap = (place: [number, number]): boolean => heap.getTop(...place) > Emerged * scale;

	if (hasBeach) {
		for (const line of getEdgeLines(edge, FineSide, FineCell, first)) {
			const behind = getBefore(line, -FineCell);
			const before = getBefore(line, 1.5 * FineCell);
			const kind = readCell(hard, ...behind) === 2 ? 'wall' : readCell(rock, ...behind) === 1 ? 'rock' : null;

			if (kind && isWet(before) && !isHeap(before)) {
				const [ax, az, bx, bz] = line;
				const land = around.getLand(...getBefore(line, -ShoreCell));

				faces.push({ax, az, bx, bz, kind, top: Math.max(land, kind === 'wall' ? scale : 0.8 * scale)});
			}
		}

		yield;

		for (const [ax, az, bx, bz, top] of around.seaWalls ?? []) {
			// the map does not say on which side the sea is
			for (const line of [[ax, az, bx, bz], [bx, bz, ax, az]]) {
				if (isWet(getBefore(line, WallReach)) && !isWet(getBefore(line, -WallReach))) {
					faces.push({ax: line[0], az: line[1], bx: line[2], bz: line[3], kind: 'wall', top});
				}
			}
		}
	}

	let heapEdge: Float32Array = null;

	if (hasBeach && !heap.isEmpty) {
		const isIn = new Uint8Array(FineSide ** 2);

		for (let i = 0; i < isIn.length; i++) {
			isIn[i] = isHeap(placeOf(Math.floor(i / FineSide), i % FineSide)) ? 1 : 0;
		}

		const [toHeap, toGap] = [yield* getDistances(i => isIn[i] === 1, FineSide), yield* getDistances(i => isIn[i] === 0, FineSide)];
		// gaps between two blocks are closed
		heapEdge = smooth(Float32Array.from(isIn, (is, i) => is ? 0.5 - toGap[i] : toHeap[i] - 0.5).map(away => (away - 1) * FineCell));

		for (const line of getEdgeLines(heapEdge, FineSide, FineCell, first)) {
			if (isWet(getBefore(line, FineCell)) && isWet(getBefore(line, 3 * FineCell))) {
				const [ax, az, bx, bz] = line;
				const top = Math.max(...[-1, -2, -3].map(away => heap.getTop(...getBefore(line, away * FineCell))), Emerged * scale);

				faces.push({ax, az, bx, bz, kind: 'armour', top});
			}
		}
	}

	return {x: x0, z: z0, ground, beach, room, share, hard, hasBeach, quay, edge, heap, heapEdge, faces};
}

/** Every cell with the eight around it */
function smooth(field: Float32Array): Float32Array {
	return field.map((_, at) => {
		const [i, j] = [Math.floor(at / FineSide), at % FineSide];
		let [sum, count] = [0, 0];

		for (let u = Math.max(0, i - 1); u <= Math.min(FineSide - 1, i + 1); u++) {
			for (let v = Math.max(0, j - 1); v <= Math.min(FineSide - 1, j + 1); v++) {
				sum += field[u * FineSide + v];
				count++;
			}
		}

		return sum / count;
	});
}

/** Of `edge`, between the middles of its cells */
function readEdge(edge: Float32Array, u: number, v: number): number {
	const [s, t] = [u * Fine - 0.5, v * Fine - 0.5].map(w => Math.max(0, Math.min(FineSide - 1.001, w)));
	const [i, j] = [Math.floor(s), Math.floor(t)];
	const row = (a: number): number => edge[a * FineSide + j] * (j + 1 - t) + edge[a * FineSide + j + 1] * (t - j);

	return row(i) * (i + 1 - s) + row(i + 1) * (s - i);
}

/** What the waves run over at a place, map units above the still sea. NaN where nothing is known or there is no surf */
export function readShoreLand({x: x0, z: z0, beach, share, hard, edge, heap, heapEdge}: ShoreLand, x: number, z: number): number {
	const [u, v] = [x / ShoreCell - x0, z / ShoreCell - z0];

	if (!(u >= 0 && v >= 0 && u < ShoreSquares && v < ShoreSquares)) {
		return NaN;
	}

	const [i, j] = [Math.floor(u), Math.floor(v)];
	const at = i * Corners + j;
	const weights = getMapmoor().getCornerWeights(i, j, u - i, v - j);
	const read = (field: Float32Array): number =>
		field[at] * weights[0] + field[at + Corners] * weights[1] + field[at + 1] * weights[2] + field[at + Corners + 1] * weights[3];
	const within = heapEdge ? -readEdge(heapEdge, u, v) : -Infinity;
	const ridge = within > HeapRidge[0][0] && within < HeapRidge[HeapRidge.length - 1][0] ? getSeaDepth(within, HeapRidge) : -Infinity;
	const height = Math.max(read(beach), heap.getTop(x, z), ridge);
	const stop = hard[Math.floor(u * Fine) * FineSide + Math.floor(v * Fine)];

	if (stop === 3) {
		return Math.max(height, 0) + HouseHeight;
	}

	if (stop === 1 || stop === 2 && readEdge(edge, u, v) < -Inset) {
		return Math.max(height, 0) + WallHeight;
	}

	return height < 0 ? height + (Deep - height) * (1 - read(share)) ** 2 : height;
}
