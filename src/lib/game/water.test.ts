import {isDeepWater, Place, stepByWater, WadeReach} from "./water";

/** Sea at x > 0, with a bridge two metres wide along x at z = 100 */
const isSea = (x: number, z: number): boolean => x > 0 && Math.abs(z - 100) > 1;
const isDeep = (x: number, z: number): boolean => isDeepWater(isSea, x, z, 1);

function walk(from: Place, dx: number, dz: number, steps: number): Place {
	let at = from;

	for (let i = 0; i < steps; i++) {
		at = stepByWater(at, {x: at.x + dx, z: at.z + dz}, isDeep);
	}

	return at;
}

describe('water', () => {
	it('is deep only away from the bank', () => {
		expect(isDeep(-1, 0)).toBe(false);
		expect(isDeep(WadeReach - 0.1, 0)).toBe(false);
		expect(isDeep(WadeReach + 0.1, 0)).toBe(true);
	});

	it('counts metres, not map units', () => {
		expect(isDeepWater(isSea, WadeReach + 0.1, 0, 1.2)).toBe(false);
	});

	it('lets a brook be waded through and not a river', () => {
		const isBand = (width: number) => (x: number): boolean => Math.abs(x) < width / 2;

		expect(isDeepWater(isBand(2), 0, 0, 1)).toBe(false);
		expect(isDeepWater(isBand(8), 0, 0, 1)).toBe(true);
	});

	it('stops who walks out to sea and lets them slide along the bank', () => {
		expect(walk({x: -5, z: 0}, 0.2, 0, 200).x).toBeLessThanOrEqual(WadeReach);
		const along = walk({x: -1, z: 0}, 0.1, 0.2, 100);

		expect(along.x).toBeLessThanOrEqual(WadeReach);
		expect(along.z).toBeGreaterThan(10);
	});

	it('lets one cross on the bridge', () => {
		expect(walk({x: -5, z: 100}, 0.2, 0, 200).x).toBeCloseTo(35);
	});

	it('lets one who fell in get out', () => {
		expect(walk({x: 20, z: 0}, -0.2, 0, 150).x).toBeCloseTo(-10);
	});
});
