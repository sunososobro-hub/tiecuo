/**
 * The ground as rings of squares around the camera, each ring twice as coarse as the one inside.
 * Corners are numbered from the south-west corner of a ring; the diagonals are those of `terrain/TerrainHeightProvider`
 * and of `GeometryGroundProjector`, or roads would cut through slopes.
 */

/** Squares along one side of a ring */
export const RingCells = 128;
export const RingCorners = RingCells + 1;
/** A ring starts this many squares inside the edge of its hole, because the two do not move in step */
const HoleFrom = RingCells / 4 + 1;
const HoleTo = RingCells * 3 / 4 - 1;

/** Position attribute (corner x, ring, corner z) and index of all rings as one mesh */
export function createRingGeometry(ringCount: number): {position: Float32Array; index: Uint32Array} {
	const position = new Float32Array(ringCount * RingCorners ** 2 * 3);
	const index: number[] = [];

	for (let ring = 0, i = 0; ring < ringCount; ring++) {
		const first = ring * RingCorners ** 2;

		for (let z = 0; z < RingCorners; z++) {
			for (let x = 0; x < RingCorners; x++) {
				position[i++] = x;
				position[i++] = ring;
				position[i++] = z;
			}
		}

		for (let z = 0; z < RingCells; z++) {
			for (let x = 0; x < RingCells; x++) {
				if (ring > 0 && x >= HoleFrom && x < HoleTo && z >= HoleFrom && z < HoleTo) {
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
			const oddX = (globalX & 1) === 1;
			const oddZ = (globalZ & 1) === 1;
			let coarse = heights[at];

			if (oddX && oddZ) {
				// the middle of a coarse square lies on its diagonal
				const isFalling = ((globalX >> 1) + (globalZ >> 1) & 1) === 1;
				const step = isFalling ? side - 1 : side + 1;
				coarse = (heights[at - step] + heights[at + step]) / 2;
			} else if (oddX) {
				coarse = (heights[at - 1] + heights[at + 1]) / 2;
			} else if (oddZ) {
				coarse = (heights[at - side] + heights[at + side]) / 2;
			}

			const i = offset + (z * RingCorners + x) * 4;
			out[i] = heights[at];
			out[i + 1] = coarse;
			out[i + 2] = (heights[at + 1] - heights[at - 1]) / (2 * cellSize);
			out[i + 3] = (heights[at + side] - heights[at - side]) / (2 * cellSize);
		}
	}
}
