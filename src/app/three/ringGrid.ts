import {CellSize, LevelCount, LevelOffsets, LevelSquares} from "~/lib/earthworks/grid";
import {WallUnit} from "~/lib/earthworks/coast";

/**
 * The ground as rings of squares around the camera, each ring twice as coarse as the one inside (the first one with
 * the squares of the known heights: four times).
 * Corners are numbered from the south-west corner of a ring; the diagonals are those of `terrain/TerrainHeightProvider`
 * and of mapmoor's `GeometryGroundProjector`, or roads would cut through slopes.
 */

/** Squares along one side of a ring */
export const RingCells = 128;
export const RingCorners = RingCells + 1;
/** The squares of the innermost rings are smaller than those of the heights we have: there roads are cut into the land */
export const FineRings = LevelCount;
/** The first ring around them: its squares are 4 times as large, so its hole is smaller */
const FineHoleFrom = RingCells / 2 - RingCells / LevelSquares[LevelCount - 1] / 2 + 2;
const FineHoleTo = RingCells - FineHoleFrom;
/** A ring starts this many squares inside the edge of its hole, because the two do not move in step */
const HoleFrom = RingCells / 4 + 1;
/** Fine rings move two squares at a time */
const LooseHoleFrom = HoleFrom + 1;

function getHole(ring: number, fineRings: number): [from: number, to: number] {
	if (ring === 0) {
		return [0, 0];
	}

	if (ring === fineRings) {
		return [FineHoleFrom, FineHoleTo];
	}

	const from = ring < fineRings ? LooseHoleFrom : HoleFrom;

	return [from, RingCells - from];
}

/** Squares along one side of a block: each is drawn only where it can be seen (#843) */
const BlockCells = 16;

/** A block of a ring: its squares, and where its corners are in the index */
export interface RingBlock {
	ring: number;
	x: number;
	z: number;
	size: number;
	start: number;
	count: number;
}

/** Position attribute (corner x, ring, corner z) and index of all rings as one mesh, block after block */
export function createRingGeometry(ringCount: number, fineRings: number = 0): {position: Float32Array; index: Uint32Array; blocks: RingBlock[]} {
	const position = new Float32Array(ringCount * RingCorners ** 2 * 3);
	const index: number[] = [];
	const blocks: RingBlock[] = [];

	for (let ring = 0, i = 0; ring < ringCount; ring++) {
		const first = ring * RingCorners ** 2;
		const [holeFrom, holeTo] = getHole(ring, fineRings);

		for (let z = 0; z < RingCorners; z++) {
			for (let x = 0; x < RingCorners; x++) {
				position[i++] = x;
				position[i++] = ring;
				position[i++] = z;
			}
		}

		for (let block = 0; block < (RingCells / BlockCells) ** 2; block++) {
			const blockX = block % (RingCells / BlockCells) * BlockCells;
			const blockZ = Math.floor(block / (RingCells / BlockCells)) * BlockCells;
			const start = index.length;

			for (let z = blockZ; z < blockZ + BlockCells; z++) {
				for (let x = blockX; x < blockX + BlockCells; x++) {
					if (x >= holeFrom && x < holeTo && z >= holeFrom && z < holeTo) {
						continue;
					}

					const a = first + z * RingCorners + x;
					const [b, c, d] = [a + 1, a + RingCorners, a + RingCorners + 1];

					if ((x + z) % 2 === 0) {
						index.push(a, d, b, a, c, d);
					} else {
						index.push(a, c, b, b, c, d);
					}
				}
			}

			// some lie in the hole altogether
			if (index.length > start) {
				blocks.push({ring, x: blockX, z: blockZ, size: BlockCells, start, count: index.length - start});
			}
		}
	}

	return {position, index: new Uint32Array(index), blocks};
}

/** The height of a ring twice as coarse at a corner of this one; only its own corners are looked at in `heights` */
function getCoarse(heights: Float32Array, at: number, side: number, globalX: number, globalZ: number): number {
	const oddX = (globalX & 1) === 1;
	const oddZ = (globalZ & 1) === 1;

	if (oddX && oddZ) {
		// the middle of a coarse square lies on its diagonal
		const isFalling = ((globalX >> 1) + (globalZ >> 1) & 1) === 1;
		const step = isFalling ? side - 1 : side + 1;

		return (heights[at - step] + heights[at + step]) / 2;
	}

	if (oddX) {
		return (heights[at - 1] + heights[at + 1]) / 2;
	}

	return oddZ ? (heights[at - side] + heights[at + side]) / 2 : heights[at];
}

/**
 * Fills one ring: height, height of the coarser ring here, and the slope towards x and z.
 * @param originX number of the south-west corner on the grid of this ring, which starts at Mercator 0, 0
 * @param heightAt height at a corner of this grid
 */
export function fillRing(
	out: Float32Array,
	offset: number,
	originX: number,
	originZ: number,
	cellSize: number,
	heightAt: (x: number, z: number) => number
): void {
	const side = Side;

	for (let z = 0; z < side; z++) {
		for (let x = 0; x < side; x++) {
			heights[z * side + x] = heightAt(originX + x - 1, originZ + z - 1);
		}
	}

	for (let z = 0; z < RingCorners; z++) {
		for (let x = 0; x < RingCorners; x++) {
			const at = (z + 1) * side + x + 1;
			const globalX = originX + x;
			const globalZ = originZ + z;
			const i = offset + (z * RingCorners + x) * 4;
			out[i] = heights[at];
			out[i + 1] = getCoarse(heights, at, side, globalX, globalZ);
			out[i + 2] = (heights[at + 1] - heights[at - 1]) / (2 * cellSize);
			out[i + 3] = (heights[at + side] - heights[at - side]) / (2 * cellSize);
		}
	}
}

/** What was built into a cell: `data` from `at` on, laid out as in `lib/earthworks/grid`. Null for untouched land */
type GetBlock = (cellX: number, cellZ: number) => {data: Float32Array; at: number} | null;

/** One around the ring on each side, for the slopes. Kept, because a ring is filled again every few steps */
const Side = RingCorners + 2;
const heights = new Float32Array(Side * Side);
const shares = new Float32Array(Side * Side);
const next = new Float32Array(Side * Side);
const slopesX = new Float32Array(Side * Side);
const slopesZ = new Float32Array(Side * Side);

/**
 * Fills one of the fine rings: the land between its known heights, and what was built into it. Towards its edge a ring
 * takes the shape of the next one, the last fine one that of the untouched land.
 * @param landAt height at a corner of the grid of the known heights
 */
export function fillFineRing(
	out: Float32Array,
	offset: number,
	level: number,
	originX: number,
	originZ: number,
	landAt: (x: number, z: number) => number,
	getBlock: GetBlock,
	isDetailed: boolean = false
): void {
	const squares = LevelSquares[level];
	const cellSize = CellSize / squares;
	const [fromX, fromZ] = [Math.floor((originX - 1) / squares), Math.floor((originZ - 1) / squares)];
	const [toX, toZ] = [Math.floor((originX + RingCorners) / squares), Math.floor((originZ + RingCorners) / squares)];
	// The known corners around it, with one more on each side
	const wide = toX - fromX + 4;
	const land = new Float64Array(wide * (toZ - fromZ + 4));

	for (let i = 0; i < land.length; i++) {
		land[i] = landAt(fromX - 1 + i % wide, fromZ - 1 + Math.floor(i / wide));
	}

	for (let cellZ = fromZ; cellZ <= toZ; cellZ++) {
		for (let cellX = fromX; cellX <= toX; cellX++) {
			const at = (cellZ - fromZ + 1) * wide + cellX - fromX + 1;
			const isEven = (cellX + cellZ & 1) === 0;
			const [startX, startZ] = [cellX * squares - originX + 1, cellZ * squares - originZ + 1];

			fillCell(heights, startX, startZ, squares, isEven, land[at], land[at + 1], land[at + wide], land[at + wide + 1]);
			fillCell(
				slopesX, startX, startZ, squares, isEven,
				(land[at + 1] - land[at - 1]) / (2 * CellSize), (land[at + 2] - land[at]) / (2 * CellSize),
				(land[at + wide + 1] - land[at + wide - 1]) / (2 * CellSize), (land[at + wide + 2] - land[at + wide]) / (2 * CellSize)
			);
			fillCell(
				slopesZ, startX, startZ, squares, isEven,
				(land[at + wide] - land[at - wide]) / (2 * CellSize), (land[at + wide + 1] - land[at - wide + 1]) / (2 * CellSize),
				(land[at + wide * 2] - land[at]) / (2 * CellSize), (land[at + wide * 2 + 1] - land[at + 1]) / (2 * CellSize)
			);
			addBlock(getBlock(cellX, cellZ), level, startX, startZ, squares);
		}
	}

	for (let z = 0; z < RingCorners; z++) {
		for (let x = 0; x < RingCorners; x++) {
			const at = (z + 1) * Side + x + 1;
			const i = offset + (z * RingCorners + x) * 4;
			const share = isDetailed ? 1 : shares[at];

			out[i] = heights[at];
			out[i + 1] = getCoarse(next, at, Side, originX + x, originZ + z);
			// The land is shaded as in the coarser rings, round over its large triangles; made ground as it is, and all of it where the
			// land is known that finely (`isDetailed`, the island of the scenery mode): a bank would be lit, and overgrown, as if it were level
			out[i + 2] = slopesX[at] * (1 - share) + (heights[at + 1] - heights[at - 1]) / (2 * cellSize) * share;
			out[i + 3] = slopesZ[at] * (1 - share) + (heights[at + Side] - heights[at - Side]) / (2 * cellSize) * share;
		}
	}
}

/** Between four corners (0 0, 1 0, 0 1, 1 1), on the two triangles they span */
function fillCell(
	out: Float32Array, startX: number, startZ: number, squares: number, isEven: boolean, a: number, b: number, c: number, d: number
): void {
	for (let j = Math.max(0, -startZ); j < squares && startZ + j < Side; j++) {
		const v = j / squares;

		for (let i = Math.max(0, -startX); i < squares && startX + i < Side; i++) {
			const u = i / squares;
			let value: number;

			if (isEven) {
				value = u > v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u;
			} else {
				value = u + v > 1 ? d + (c - d) * (1 - u) + (b - d) * (1 - v) : a + (b - a) * u + (c - a) * v;
			}

			out[(startZ + j) * Side + startX + i] = value;
		}
	}
}

function addBlock(block: ReturnType<GetBlock>, level: number, startX: number, startZ: number, squares: number): void {
	const hasNext = level + 1 < LevelCount;

	for (let j = Math.max(0, -startZ); j < squares && startZ + j < Side; j++) {
		for (let i = Math.max(0, -startX); i < squares && startX + i < Side; i++) {
			const at = (startZ + j) * Side + startX + i;

			next[at] = heights[at];
			shares[at] = 0;

			if (block === null) {
				continue;
			}

			const from = block.at + (LevelOffsets[level] + j * squares + i) * 2;

			if (hasNext && (i & 1) === 0 && (j & 1) === 0) {
				next[at] += block.data[block.at + (LevelOffsets[level + 1] + j * squares / 4 + i / 2) * 2];
			}

			heights[at] += block.data[from];
			shares[at] = block.data[from + 1];
		}
	}
}

/**
 * A lid on the height of the ground somewhere, and where nothing grows: the cuttings and the track of the scenery train
 * (#1163). Mercator meters, heights scaled as the texture has them
 */
export interface GroundCut {
	/** Outside it `top` is Infinity */
	box: [x0: number, z0: number, x1: number, z1: number];
	/** No higher than this. `grid`: side of the squares the ground is drawn with there */
	top: (x: number, z: number, grid: number) => number;
	isCleared: (x: number, z: number) => boolean;
}

/** Corners of the ring being cut that went down, and its shape in the coarser ring */
const lowered = new Uint8Array(RingCorners * RingCorners);
const coarse = new Float32Array(RingCorners * RingCorners);

/** Takes the ground of a filled fine ring down to under the lid. isNextFine: the ring around it is cut too */
export function cutRing(
	out: Float32Array, offset: number, originX: number, originZ: number, cellSize: number, isNextFine: boolean, cut: GroundCut
): void {
	const [x0, z0, x1, z1] = cut.box;
	const from = (low: number, origin: number): number => Math.max(0, Math.floor(low / cellSize) - origin - 2);
	const to = (high: number, origin: number): number => Math.min(RingCells, Math.ceil(high / cellSize) - origin + 2);
	const [left, right, top, bottom] = [from(x0, originX), to(x1, originX), from(z0, originZ), to(z1, originZ)];

	if (left > right || top > bottom) {
		return;
	}

	lowered.fill(0);

	for (let z = top; z <= bottom; z++) {
		for (let x = left; x <= right; x++) {
			const at = z * RingCorners + x;
			const i = offset + at * 4;
			const [placeX, placeZ] = [(originX + x) * cellSize, (originZ + z) * cellSize];
			const height = cut.top(placeX, placeZ, cellSize);

			if (height < out[i]) {
				out[i] = height;
				lowered[at] = 1;
			}

			// its corners are every second one here; the others lie between them, as in `getCoarse`
			if (isNextFine && !((originX + x & 1) || (originZ + z & 1))) {
				coarse[at] = Math.min(out[i + 1], cut.top(placeX, placeZ, cellSize * 2));
			}
		}
	}

	for (let z = top; z <= bottom; z++) {
		for (let x = left; x <= right; x++) {
			const at = z * RingCorners + x;
			const i = offset + at * 4;
			const [globalX, globalZ] = [originX + x, originZ + z];
			const isInside = x > left && x < right && z > top && z < bottom;

			if (isNextFine && (isInside || !((globalX & 1) || (globalZ & 1)))) {
				out[i + 1] = Math.min(out[i + 1], getCoarse(coarse, at, RingCorners, globalX, globalZ));
			}

			// the banks are shaded by the way they really lie
			if (isInside && (lowered[at] || lowered[at - 1] || lowered[at + 1] || lowered[at - RingCorners] || lowered[at + RingCorners])) {
				out[i + 2] = (out[i + 4] - out[i - 4]) / (2 * cellSize);
				out[i + 3] = (out[i + RingCorners * 4] - out[i - RingCorners * 4]) / (2 * cellSize);
			}
		}
	}
}

/** Where the walls of quays are in a cell, see `WallBuffers` */
type GetWall = (cellX: number, cellZ: number) => {data: Int16Array; at: number} | undefined;

const drops = new Float32Array(Side * Side);

/**
 * How far each corner of a fine ring is moved aside to a wall, x and z, and how far down, and then how far down in the
 * shape of the next ring, which it takes towards its edge. @returns whether there is any wall
 */
export function fillWalls(out: Float32Array, offset: number, level: number, originX: number, originZ: number, getWall: GetWall): boolean {
	const squares = LevelSquares[level];
	const hasNext = level + 1 < LevelCount;
	let hasWall = false;

	out.fill(0, offset, offset + RingCorners ** 2 * 4);
	drops.fill(0);

	for (let cellZ = Math.floor((originZ - 1) / squares); cellZ * squares <= originZ + RingCorners; cellZ++) {
		for (let cellX = Math.floor((originX - 1) / squares); cellX * squares <= originX + RingCorners; cellX++) {
			const wall = getWall(cellX, cellZ);

			if (!wall) {
				continue;
			}

			hasWall = true;

			for (let i = 0; i < squares * squares; i++) {
				const [u, v] = [i % squares, Math.floor(i / squares)];
				const [x, z] = [cellX * squares + u - originX, cellZ * squares + v - originZ];

				if (x < -1 || z < -1 || x > RingCorners || z > RingCorners) {
					continue;
				}

				if (hasNext && u % 2 === 0 && v % 2 === 0) {
					drops[(z + 1) * Side + x + 1] = wall.data[wall.at + (LevelOffsets[level + 1] + v / 2 * squares / 2 + u / 2) * 3 + 2] / WallUnit;
				}

				for (let k = 0; k < 3 && x >= 0 && z >= 0 && x < RingCorners && z < RingCorners; k++) {
					out[offset + (z * RingCorners + x) * 4 + k] = wall.data[wall.at + (LevelOffsets[level] + i) * 3 + k] / WallUnit;
				}
			}
		}
	}

	for (let z = 0; hasWall && hasNext && z < RingCorners; z++) {
		for (let x = 0; x < RingCorners; x++) {
			out[offset + (z * RingCorners + x) * 4 + 3] = getCoarse(drops, (z + 1) * Side + x + 1, Side, originX + x, originZ + z);
		}
	}

	return hasWall;
}
