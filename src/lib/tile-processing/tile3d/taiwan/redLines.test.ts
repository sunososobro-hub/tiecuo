import getRedLines from "~/lib/tile-processing/tile3d/taiwan/redLines";


describe('red lines', () => {
	// The road is at z < 0 ... the kerb runs along x with the road on its left
	const kerb: [number, number][] = [[0, 0], [20, 0]];

	it('lie on the road side of a kerb with paving behind it', () => {
		const [line] = getRedLines([kerb], (_, z) => z < 0);

		expect(line.every(([, z]) => z > 0)).toBe(true);
	});

	it('are left out where nothing is paved behind, and stop where the paving stops', () => {
		expect(getRedLines([kerb], () => false)).toEqual([]);

		const [line] = getRedLines([kerb], x => x < 10);

		expect(line[line.length - 1][0]).toBeCloseTo(10);
	});
});
