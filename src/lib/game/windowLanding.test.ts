import {describe, expect, it} from "@jest/globals";
import {findLanding, findOpenYaw, LandingGround} from "./windowLanding";

/** A floor with a cupboard round about (0, 0) */
const ground = (isBlocked: (x: number, z: number) => boolean): LandingGround => ({
	isFree: (x, z) => !isBlocked(x, z),
	isClear: (a, b) => b.x > -1,
	step: (from, x, z) => isBlocked(x, z) ? from : {x, z}
});

describe('where one comes down through a window (#855)', () => {
	it('is not in the cupboard but next to it', () => {
		const spot = findLanding({x: 0, z: 0}, ground((x, z) => Math.hypot(x, z) < 0.5), 1);
		expect(Math.hypot(spot.x, spot.z)).toBeGreaterThanOrEqual(0.5);
		expect(Math.hypot(spot.x, spot.z)).toBeLessThan(1);
	});

	it('is nowhere when there is no room to walk in', () => {
		expect(findLanding({x: 0, z: 0}, ground((x, z) => Math.hypot(x, z) > 0.5), 1)).toBeNull();
	});

	it('is beyond the furniture right under the window, never beyond a wall (#992)', () => {
		const under = ground((x, z) => Math.hypot(x, z) < 0.5);
		// from in the furniture nothing is in a straight line, but by the walls alone it is
		const boxed: LandingGround = {...under, isClear: () => false};
		expect(findLanding({x: 0, z: 0}, boxed, 1)).toBeNull();
		expect(findLanding({x: 0, z: 0}, {...boxed, isSameRoom: (a, b) => b.x > 0}, 1).x).toBeGreaterThan(0);
	});

	it('turns one from the wall to the room', () => {
		const at = {x: 0, z: 0};
		const yaw = findOpenYaw(at, Math.PI, {...ground(() => false), isClear: (a, b) => b.x > -1}, 1);
		expect(Math.cos(yaw)).toBeGreaterThan(-0.3);
		expect(findOpenYaw(at, 0, ground(() => false), 1)).toBe(0);
	});
});
