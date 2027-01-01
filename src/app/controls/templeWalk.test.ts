import WalkCollision from "./WalkCollision";
import createTempleGround from "./templeGround";
import {getTempleStep, getTempleWalls, TempleScale} from "~/lib/scenery/temple";

/** Walks in the meters of the temple (#1033), as three/temple.ts hands it to the walking person, on level ground */
function walk(...way: [number, number][]): {x: number; z: number; feet: number} {
	const collision = new WalkCollision(() => [], 600);

	collision.solids.push({
		position: {x: -300, z: -300},
		extrudedMesh: {positions: new Float32Array(getTempleWalls(-0.5, 4).map((v, i) => v + (i % 3 === 1 ? 0 : 300)))},
		instanceBuffers: new Map()
	} as any);
	collision.floors.push((x, z) => getTempleStep(x, z));

	let [x, z] = way[0];
	let feet = 0;

	for (const to of way.slice(1)) {
		for (let i = 0; i < 600; i++) {
			const left = Math.hypot(to[0] - x, to[1] - z);

			if (left < 0.1) {
				break;
			}

			const at = collision.push(x + (to[0] - x) / left * 0.1, z + (to[1] - z) / left * 0.1, feet, 0.3);

			[x, z] = [at.x, at.z];
			feet = collision.getFloorHeight(x, z, feet) ?? 0;
		}
	}

	return {x, z, feet};
}

describe('walking at the temple', () => {
	const toTheDoor: [number, number][] = [[0, 15], [0, 10], [2, 7.4], [0, 5], [0, 0.5]];

	it('goes in at the gate, up the steps and to all four', () => {
		const inside = walk(...toTheDoor);

		expect(inside.z).toBeCloseTo(0.5, 0);
		expect(inside.feet).toBeCloseTo(0.39);

		for (const x of [-2.05, -0.58, 0.77, 2.12]) {
			const before = walk(...toTheDoor, [x, 0.3], [x, -0.8]);

			expect(before.x).toBeCloseTo(x, 0);
			expect(before.z).toBeLessThan(-0.6);
		}
	});

	it('goes into both wings', () => {
		for (const side of [-1, 1]) {
			const inside = walk([0, 5.3], [side * 8, 5.3]);

			expect(Math.abs(inside.x)).toBeGreaterThan(7.5);
			expect(inside.feet).toBeCloseTo(0.29);
		}
	});

	it('is stopped by the wall of the yard, on all four sides, and by the altar tables', () => {
		expect(walk([15, 2], [5, 2]).x).toBeGreaterThan(10.5);
		expect(walk([-15, 2], [-5, 2]).x).toBeLessThan(-10.5);
		expect(walk([3, -9], [3, -3]).z).toBeLessThan(-5.3);
		expect(walk([6, 16], [6, 9]).z).toBeGreaterThan(12.1);
		expect(walk(...toTheDoor, [0, -3]).z).toBeGreaterThan(-1.3);
	});
});

describe('the ground under the temple coming late', () => {
	const center = {x: 1000, z: 1000};

	it('keeps floor and walls at the ground as it is now, coarse first and leveled after', () => {
		const collision = new WalkCollision(() => [], 600);
		const place = createTempleGround(collision, center, 600);
		// in the hall, in the meters of the map, and before the altar tables
		const [x, z] = [center.x + TempleScale, center.z];
		const atTables = center.z - 1.35 * TempleScale;

		place(-1);
		expect(collision.getFloorHeight(x, z, -1)).toBeCloseTo(-1 + 0.3888 * TempleScale);

		place(2.6);
		const floor = 2.6 + 0.3888 * TempleScale;

		expect(collision.getFloorHeight(x, z, 2.6)).toBeCloseTo(floor);
		expect(collision.push(x, atTables, floor, 0.3).z).toBeGreaterThan(atTables + 0.2);
		expect(collision.solids).toHaveLength(1);
	});
});
