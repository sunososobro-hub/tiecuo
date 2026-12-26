import {CellSize, getCornerWeights, LevelCount, LevelSquares} from "~/lib/earthworks/grid";

/**
 * The ground as rings of squares around the camera, each ring twice as coarse as the one inside (the first one with
 * the squares of the known heights: four times).
 * Corners are numbered from the south-west corner of a ring; the diagonals are those of `terrain/TerrainHeightProvider`
 * and of `GeometryGroundProjector`, or roads would cut through slopes.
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

/** Position attribute (corner x, ring, corner z) and index of all rings as one mesh */
export function createRingGeometry(ringCount: number, fineRings: number = 0): {position: Float32Array; index: Uint32Array} {
	const position = new Float32Array(ringCount * RingCorners ** 2 * 3);
	const index: number[] = [];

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

		for (let z = 0; z < RingCells; z++) {
			for (let x = 0; x < RingCells; x++) {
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
	}

	return {position, index: new Uint32Array(index)};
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
	const side = RingCorners + 2;
	const heights = new Float32Array(side * side);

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

/** Meters up or down and the share of made ground at a corner of the grid of a level */
type ReadEarthworks = (level: number, x: number, z: number, out: [change: number, share: number]) => void;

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
	read: ReadEarthworks
): void {
	const squares = LevelSquares[level];
	const cellSize = CellSize / squares;
	const side = RingCorners + 2;
	const land = new Land(
		Math.floor((originX - 1) / squares), Math.floor((originZ - 1) / squares), Math.ceil(side / squares) + 2, landAt
	);
	const heights = new Float32Array(side * side);
	const next = new Float32Array(side * side);
	const shares = new Float32Array(side * side);
	const changed: [number, number] = [0, 0];

	for (let z = 0; z < side; z++) {
		for (let x = 0; x < side; x++) {
			const [cornerX, cornerZ] = [originX + x - 1, originZ + z - 1];
			const at = z * side + x;
			const height = land.getAt(cornerX / squares, cornerZ / squares, 0);

			read(level, cornerX, cornerZ, changed);
			heights[at] = height + changed[0];
			shares[at] = changed[1];
			next[at] = height;

			if (level + 1 < LevelCount && (cornerX & 1) === 0 && (cornerZ & 1) === 0) {
				read(level + 1, cornerX / 2, cornerZ / 2, changed);
				next[at] += changed[0];
			}
		}
	}

	for (let z = 0; z < RingCorners; z++) {
		for (let x = 0; x < RingCorners; x++) {
			const at = (z + 1) * side + x + 1;
			const [globalX, globalZ] = [originX + x, originZ + z];
			const i = offset + (z * RingCorners + x) * 4;
			const share = shares[at];

			out[i] = heights[at];
			out[i + 1] = getCoarse(next, at, side, globalX, globalZ);
			// The land is shaded as in the coarser rings, round over its large triangles; made ground as it is
			out[i + 2] = land.getAt(globalX / squares, globalZ / squares, 1) * (1 - share) +
				(heights[at + 1] - heights[at - 1]) / (2 * cellSize) * share;
			out[i + 3] = land.getAt(globalX / squares, globalZ / squares, 2) * (1 - share) +
				(heights[at + side] - heights[at - side]) / (2 * cellSize) * share;
		}
	}
}

/** Height and the slope towards x and z of some of the land, between its corners */
class Land {
	private readonly values: Float64Array;

	public constructor(
		private readonly fromX: number,
		private readonly fromZ: number,
		private readonly side: number,
		heightAt: (x: number, z: number) => number
	) {
		const wide = side + 2;
		const heights = Float64Array.from({length: wide * wide}, (_, i) =>
			heightAt(fromX + i % wide - 1, fromZ + Math.floor(i / wide) - 1));

		this.values = new Float64Array(side * side * 3);

		for (let i = 0; i < side * side; i++) {
			const at = (Math.floor(i / side) + 1) * wide + i % side + 1;

			this.values[i * 3] = heights[at];
			this.values[i * 3 + 1] = (heights[at + 1] - heights[at - 1]) / (2 * CellSize);
			this.values[i * 3 + 2] = (heights[at + wide] - heights[at - wide]) / (2 * CellSize);
		}
	}

	/** x, z counted in corners of the land. part: 0 height, 1 and 2 slope */
	public getAt(x: number, z: number, part: 0 | 1 | 2): number {
		const [cornerX, cornerZ] = [Math.floor(x), Math.floor(z)];
		const weights = getCornerWeights(cornerX, cornerZ, x - cornerX, z - cornerZ);
		const at = (cornerZ - this.fromZ) * this.side + cornerX - this.fromX;

		return weights[0] * this.values[at * 3 + part] + weights[1] * this.values[(at + 1) * 3 + part] +
			weights[2] * this.values[(at + this.side) * 3 + part] + weights[3] * this.values[(at + this.side + 1) * 3 + part];
	}
}
