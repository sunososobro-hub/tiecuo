import {isTilePointInTestArea} from "./testArea";

describe('Test area', () => {
	// The tile of the start position (24.9137, 121.1457), about 555 m wide
	const at = (x: number, z: number): boolean => isTilePointInTestArea(54821, 28082, x, z, 554.6);

	it('should take x as north and z as east inside a tile', () => {
		// 0.63 to 1 of the way east, 0.2 to 0.74 of the way north
		expect(at(250, 450)).toBe(true);
		expect(at(450, 250)).toBe(false);
		expect(at(250, 300)).toBe(false);
		expect(at(50, 450)).toBe(false);
	});
});
