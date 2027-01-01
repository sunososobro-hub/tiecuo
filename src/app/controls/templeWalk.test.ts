import WalkCollision from "./WalkCollision";
import createTempleGround from "./templeGround";
import {getTempleStep, getTempleWalls, TempleScale} from "~/lib/scenery/temple";

/** Walks in the meters of the temple (#1033), as three/temple.ts hands it to the walking person, on level ground */
function walk(from: [number, number], to: [number, number]): {x: number; z: number; feet: number} {
	const collision = new WalkCollision(() => [], 600);

	collision.solids.push({
		position: {x: -300, z: -300},
		extrudedMesh: {positions: new Float32Array(getTempleWalls(-0.5, 4).map((v, i) => v + (i % 3 === 1 ? 0 : 300)))},
		instanceBuffers: new Map()
	} as any);
	collision.floors.push((x, z) => getTempleStep(x, z));

	let [x, z] = from;
	let feet = 0;

	for (let i = 0; i < 600; i++) {
		const left = Math.hypot(to[0] - x, to[1] - z);

		if (left < 0.1) {
			break;
		}

		const at = collision.push(x + (to[0] - x) / left * 0.1, z + (to[1] - z) / left * 0.1, feet, 0.3);

		[x, z] = [at.x, at.z];
		feet = collision.getFloorHeight(x, z, feet) ?? 0;
	}

	return {x, z, feet};
}

describe('walking at the temple', () => {
	it('goes up the steps and in to all four', () => {
		const inside = walk([0, 24], [0, -3]);

		expect(inside.z).toBeCloseTo(-3, 0);
		expect(inside.feet).toBeCloseTo(0.9);

		for (const x of [-9.6, -4.8, 4.8, 9.6]) {
			expect(walk([x, -2], [x, -8.5]).z).toBeLessThan(-7.5);
		}
	});

	it('is stopped by the side of the platform and behind the altar tables', () => {
		expect(walk([25, 0], [10, 0]).x).toBeGreaterThan(18);
		expect(walk([0, 24], [0, 24]).feet).toBe(0);
	});
});

describe('the ground under the temple coming late', () => {
	const center = {x: 1000, z: 1000};

	it('keeps floor and walls at the ground as it is now, coarse first and leveled after', () => {
		const collision = new WalkCollision(() => [], 600);
		const place = createTempleGround(collision, center, 600);
		// before the cushions of the hall, in the meters of the map
		const [x, z] = [center.x, center.z - 3 * TempleScale];
		const atTables = center.z - 9.4 * TempleScale;

		place(-1);
		expect(collision.getFloorHeight(x, z, -1)).toBeCloseTo(-1 + 0.9 * TempleScale);

		place(2.6);
		const floor = 2.6 + 0.9 * TempleScale;

		expect(collision.getFloorHeight(x, z, 2.6)).toBeCloseTo(floor);
		expect(collision.push(center.x + 7 * TempleScale, atTables, floor, 0.3).z).toBeGreaterThan(atTables + 0.2);
		expect(collision.solids).toHaveLength(1);
	});
});
