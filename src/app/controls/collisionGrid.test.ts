import CollisionGrid from "./collisionGrid";

const wall = (x: number, z: number): number[] => [x, 0, z, x + 4, 0, z, x + 4, 3, z];
const flat = (x: number, z: number): number[] => [x, 5, z, x + 4, 5, z, x + 4, 5, z + 4];

test('a far part of the tile is not sorted until somebody asks about it, and then once', () => {
	const grid = new CollisionGrid(() => false);
	const near = jest.fn(() => grid.addTriangle(wall(1, 1)));
	const far = jest.fn(() => grid.addTriangle(wall(401, 401)));

	grid.addLater(1, 1, 5, 1, near);
	grid.addLater(401, 401, 405, 401, far);

	expect(grid.getWalls(0, 0)).toHaveLength(1);
	expect(grid.getWalls(0, 0)).toHaveLength(1);
	expect(near).toHaveBeenCalledTimes(1);
	expect(far).not.toHaveBeenCalled();
	expect(grid.getWalls(50, 50)).toHaveLength(1);
});

test('something across many blocks is there from whichever side one asks, and not twice', () => {
	const grid = new CollisionGrid(() => false);
	grid.addTrianglesLater([-100, 0, 4, 200, 0, 4, 200, 9, 4], 0, 3, 7);

	expect(grid.getWalls(24, 0)).toHaveLength(1);
	expect(grid.getWalls(-10, 0)).toHaveLength(1);
	expect(grid.getWalls(-10, 0)[0]).toMatchObject({bottom: 0, top: 9, owner: 7});
});

test('every triangle is found, however many there are, walls and roofs apart', () => {
	const grid = new CollisionGrid(() => false);
	const positions = Array.from({length: 1000}, (_, i) => (i % 2 ? wall : flat)(i % 30 * 8 + 1, Math.floor(i / 30) * 8 + 1)).flat();
	grid.addTrianglesLater(new Float32Array(positions), 0, positions.length / 3);

	for (let i = 0; i < 1000; i++) {
		const cell: [number, number] = [i % 30, Math.floor(i / 30)];
		expect([grid.getWalls(...cell)?.length ?? 0, grid.getRoofs(...cell)?.length ?? 0]).toEqual(i % 2 ? [1, 0] : [0, 1]);
	}
});
