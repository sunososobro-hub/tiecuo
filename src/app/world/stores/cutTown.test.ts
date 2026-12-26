import {isOnWall} from "./cutTown";

const wall = {ax: 0, az: 0, bx: 10, bz: 0, nx: 0, nz: 1};

test('a sign goes with the wall it hangs on, not with the wall of the house next door', () => {
	expect(isOnWall({walls: [wall]}, 5, 0.1, 0.6)).toBe(true);
	expect(isOnWall({walls: [wall]}, 12, 0.1, 0.6)).toBe(false);
	expect(isOnWall({walls: [wall]}, 5, 3, 0.6)).toBe(false);
});
