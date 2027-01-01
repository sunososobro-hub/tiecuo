import isShingle from "~/lib/tile-processing/tile3d/shoreGravel";

// Where it goes by what the map draws: mapmoor test/surroundings.test.ts
it('has shingle by the sea on low land only (#780)', () => {
	const at = (sea: number, height: number, scale: number = 1): boolean => isShingle({getSea: () => sea, getHeight: () => height}, scale)(10, 20);

	expect(at(1, 1)).toBe(true);
	expect(at(0, 1)).toBe(false);
	expect(at(1, 20)).toBe(false);
	// heights come in units of the tile
	expect(at(1, 8.5, 1.1)).toBe(true);
});
