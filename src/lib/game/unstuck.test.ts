import {describe, expect, it} from "@jest/globals";
import {Cooldown, createStuck, findWayOut, Ground, stepStuck} from "./unstuck";

describe('stuck (#810)', () => {
	const push = (seconds: number, speed: number): boolean => {
		const stuck = createStuck();
		let isOffered = false;

		for (let t = 0; t < seconds; t += 0.1) {
			isOffered = stepStuck(stuck, speed * t, 0, true, 0.1, 1);
		}

		return isOffered;
	};

	it('is told after four seconds of pushing that get nowhere', () => {
		expect(push(3.5, 0)).toBe(false);
		expect(push(4.5, 0)).toBe(true);
		expect(push(10, 1)).toBe(false);
	});

	it('is not told of somebody standing, nor again right away', () => {
		const stuck = createStuck();

		for (let i = 0; i < 100; i++) {
			expect(stepStuck(stuck, 0, 0, false, 0.1, 1)).toBe(false);
		}

		Object.assign(stuck, {pushed: 0, wait: Cooldown});

		for (let i = 0; i < 100; i++) {
			expect(stepStuck(stuck, 0, 0, true, 0.1, 1)).toBe(false);
		}
	});

	/** A wall along x = 1; on this side only z < -3 has room, behind the wall everything does */
	const ground: Ground = {
		isClear: (a, b) => (a.x - 1) * (b.x - 1) > 0,
		isFree: (x, z) => x > 1.1 || x < 0.9 && z < -3
	};

	it('sets one on free ground on the same side of the wall, never behind it', () => {
		const to = findWayOut({x: 0.55, z: 0}, ground, 1);
		expect(to.x).toBeLessThan(0.9);
		expect(to.z).toBeLessThan(-3);
	});

	it('gives nothing when there is no such place', () => {
		expect(findWayOut({x: 0.55, z: 0}, {...ground, isFree: x => x > 1.1}, 1)).toBeNull();
	});

	it('takes the place nearest to where it is told to go', () => {
		const open: Ground = {isClear: () => true, isFree: () => true};
		const to = findWayOut({x: 0, z: 0}, open, 1, {x: 3, z: 0});
		expect(Math.hypot(to.x - 3, to.z)).toBeLessThan(0.3);
	});
});
