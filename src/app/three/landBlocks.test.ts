import findSeenLand from "./landBlocks";
import {createRingGeometry, RingCells} from "./ringGrid";

const {index, blocks} = createRingGeometry(4, 1);
const cells = [1, 2, 4, 8];
const origins = cells.map(cell => ({x: -RingCells / 2 * cell, z: -RingCells / 2 * cell}));
const count = (ranges: number[]): number => ranges.reduce((sum, value, i) => sum + (i % 2 ? value : 0), 0);

test('the blocks are the whole ground, one after the other', () => {
	expect(blocks[0].start).toBe(0);
	blocks.slice(1).forEach((block, i) => expect(block.start).toBe(blocks[i].start + blocks[i].count));
	expect(blocks.reduce((sum, block) => sum + block.count, 0)).toBe(index.length);
	expect(findSeenLand(blocks, origins, cells, [])).toEqual([0, index.length]);
});

test('what is behind the camera is left out, and nothing in front of it', () => {
	// looks along x, ninety degrees wide
	const s = Math.SQRT1_2;
	const ranges = findSeenLand(blocks, origins, cells, [[s, 0, s, 0], [s, 0, -s, 0]]);

	expect(count(ranges)).toBeLessThan(index.length * 0.5);

	for (const {ring, x, z, size, start} of blocks) {
		const cell = cells[ring];
		const [px, pz] = [origins[ring].x + (x + size / 2) * cell, origins[ring].z + (z + size / 2) * cell];

		if (px > Math.abs(pz)) {
			expect(ranges.some((from, i) => i % 2 === 0 && start >= from && start < from + ranges[i + 1])).toBe(true);
		}
	}
});
