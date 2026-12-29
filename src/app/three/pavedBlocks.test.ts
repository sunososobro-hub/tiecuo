import {describe, expect, it} from "@jest/globals";
import {isUnderBlock, PavedBlock} from "~/app/three/pavedBlocks";

/** Share of one block that is covered, when the usage is the same all round */
const covered = (cellX: number, cellZ: number, usage: number): number => {
	let count = 0;

	for (let i = 0; i < 100; i++) {
		count += +isUnderBlock((cellX + (i % 10 + 0.5) / 10) * PavedBlock, (cellZ + (Math.floor(i / 10) + 0.5) / 10) * PavedBlock, () => usage);
	}

	return count / 100;
};
const Cells = Array.from({length: 200}, (_, i): [number, number] => [i % 20 - 7, Math.floor(i / 20) + 1000]);

describe('paving blocks', () => {
	it('are whole by the houses, none in the open, and each there or not at the edge, never faded', () => {
		for (const [x, z] of Cells) {
			expect(covered(x, z, 1)).toBeGreaterThan(0.9);
			expect(covered(x, z, 0.3)).toBe(0);
		}

		const edge = Cells.map(([x, z]) => covered(x, z, 0.65));

		expect(edge.filter(share => share === 0).length).toBeGreaterThan(20);
		// what is there keeps most of itself
		expect(edge.filter(share => share > 0.5).length).toBeGreaterThan(20);
	});
});
