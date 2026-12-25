import {describe, expect, it} from "@jest/globals";
import openBuilding from "./openBuilding";
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";

/** A box house 8 x 6 m and 7 m high on flat ground, as the map builds it */
function house(): {buffers: any; size: number} {
	const corners = [[100, 100], [100, 106], [108, 106], [108, 100]];
	const position: number[] = [], normal: number[] = [];

	const triangle = (points: number[][], n: number[]): void => {
		for (const p of points) {
			position.push(...p);
			normal.push(...n);
		}
	};

	corners.forEach(([ax, az], i) => {
		const [bx, bz] = corners[(i + 1) % 4];
		const n = [-(bz - az) / Math.hypot(bx - ax, bz - az), 0, (bx - ax) / Math.hypot(bx - ax, bz - az)];

		triangle([[ax, 0, az], [bx, 0, bz], [bx, 7, bz]], n);
		triangle([[ax, 0, az], [bx, 7, bz], [ax, 7, az]], n);
	});

	const [a, b, c, d] = corners.map(([x, z]) => [x, 7, z]);
	triangle([a, b, c], [0, 1, 0]);
	triangle([a, c, d], [0, 1, 0]);

	const size = position.length / 3;

	return {size, buffers: {
		positionBuffer: new Float32Array(position), normalBuffer: new Float32Array(normal),
		uvBuffer: new Float32Array(size * 2), colorBuffer: new Uint8Array(size * 3),
		textureIdBuffer: new Uint8Array(size), localIdBuffer: new Uint32Array(size)
	}};
}

describe('openBuilding', () => {
	const {buffers, size} = house();
	const interior = openBuilding(buffers, 0, size, () => 0);
	const tile: CollisionTile = {
		position: {x: 0, z: 0},
		extrudedMesh: {positions: new Float32Array(0)},
		instanceBuffers: new Map(),
		interiors: [interior]
	};
	const collision = new WalkCollision(() => [tile], 611);
	const walk = (x: number, z: number, dx: number, dz: number): {x: number; z: number} => {
		let point = {x, z};

		for (let i = 0; i < 40; i++) {
			point = collision.push(point.x + dx, point.z + dz, 0, 0.35);
		}

		return point;
	};

	it('lets the person in through the door, and stops at the far wall', () => {
		const {x, z, inX, inZ} = interior.door;
		const end = walk(x - inX * 2, z - inZ * 2, inX * 0.25, inZ * 0.25);

		expect(collision.getFloorHeight(end.x, end.z, 0)).toBeCloseTo(0.06);
	});

	it('is a wall beside the door', () => {
		const {x, z, inX, inZ} = interior.door;
		const end = walk(x - inX * 2 + inZ * 2, z - inZ * 2 - inX * 2, inX * 0.25, inZ * 0.25);

		expect(collision.getFloorHeight(end.x, end.z, 0)).toBeNull();
	});
});
