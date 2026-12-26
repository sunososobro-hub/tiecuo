import {cutWall, getLamps, getRoomColors} from "./roomMesh";

describe('rooms', () => {
	it('leaves the openings of a wall out', () => {
		const pieces = cutWall(5, 0, 3, [{from: 1, to: 2, bottom: 0, top: 2.4}, {from: 3, to: 4, bottom: 1, top: 2}]);
		const area = pieces.reduce((sum, [s0, s1, y0, y1]) => sum + (s1 - s0) * (y1 - y0), 0);

		expect(area).toBeCloseTo(15 - 2.4 - 1);
	});

	it('looks the same every time and differs between houses', () => {
		expect(getRoomColors(12345)).toEqual(getRoomColors(12345));
		expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(i => JSON.stringify(getRoomColors(i * 7919)))).size).toBeGreaterThan(4);
	});

	it('hangs at least one lamp', () => {
		expect(getLamps([[[0, 0], [2, 0], [0, 2]]], 1).length).toBeGreaterThan(0);
		expect(getLamps([[[0, 0], [12, 0], [12, 12]], [[0, 0], [12, 12], [0, 12]]], 1)).toHaveLength(9);
	});
});
