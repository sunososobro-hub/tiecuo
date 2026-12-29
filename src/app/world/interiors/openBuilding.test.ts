import {describe, expect, it} from "@jest/globals";
import MathUtils from "~/lib/math/MathUtils";
import openBuilding from "./openBuilding";
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";

/** A box house 8 x 6 m and 7 m high on flat ground, as the map builds it */
function house(bottom: number = 0): {buffers: any; size: number} {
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

		triangle([[ax, bottom, az], [bx, bottom, bz], [bx, 7, bz]], n);
		triangle([[ax, bottom, az], [bx, 7, bz], [ax, 7, az]], n);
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

	it('puts the floor on the ground when the walls reach down into a slope', () => {
		const sunk = house(-2);
		const opened = openBuilding(sunk.buffers, 0, sunk.size, (x) => (x - 100) * 0.05);

		expect(opened.floorHeight).toBeGreaterThan(0.4);
		expect(opened.floorHeight).toBeLessThan(0.5);
	});

	it('stays shut when the ground is too far above the street', () => {
		expect(openBuilding(buffers, 0, size, () => 6)).toBeNull();
	});

	it('does not give a temple a door', () => {
		const temple = house();
		temple.buffers.colorBuffer.set([0xC8, 0x45, 0x2F], (temple.size - 1) * 3);

		expect(openBuilding(temple.buffers, 0, temple.size, () => 0)).toBeNull();
	});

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

describe('a building of the map in the trial area', () => {
	it('is opened behind a shut door, which lets the person in once it is open', () => {
		const {buffers, size} = house();
		const {x: originX, y: originZ} = MathUtils.degrees2meters(24.9137, 121.1457);
		const position = {x: originX - 100, z: originZ - 100};
		const hidden = new Set<number>();
		const tile: CollisionTile = {
			position,
			extrudedMesh: {positions: buffers.positionBuffer, data: buffers},
			instanceBuffers: new Map(),
			interiors: [],
			buildingOffsetMap: new Map([[7, [0, size]]]),
			isBuildingVisible: id => !hidden.has(id),
			addInterior: (id, interior) => {
				hidden.add(id);
				tile.interiors.push(interior);
			}
		};
		const collision = new WalkCollision(() => [tile], 611);

		collision.openNear(originX, originZ, () => 0);

		const [door] = collision.getDoors(tile);
		const {x, z, inX, inZ} = tile.interiors[0].door;
		const isInside = (): boolean => {
			let point = {x: position.x + x - inX * 2, z: position.z + z - inZ * 2};

			for (let i = 0; i < 20; i++) {
				point = collision.push(point.x + inX * 0.25, point.z + inZ * 0.25, 0, 0.35);
			}

			return (point.x - position.x - x) * inX + (point.z - position.z - z) * inZ > 1;
		};

		expect(collision.findDoor(position.x + x - inX, position.z + z - inZ)).toBe(door);
		expect(isInside()).toBe(false);
		door.state.isOpen = true;
		expect(isInside()).toBe(true);
	});
});

describe('openBuilding in a row', () => {
	it('puts the door on a wall which is not against the neighbor', () => {
		for (const offset of [6, -6]) {
			const {buffers, size} = house();
			const positions = Array.from(buffers.positionBuffer as Float32Array);
			const twice = <T extends Float32Array | Uint8Array | Uint32Array>(a: T): T => (
				new (a.constructor as any)([...a, ...a])
			);
			const row: any = Object.fromEntries(Object.entries(buffers).map(([k, v]) => [k, twice(v as Float32Array)]));
			row.positionBuffer.set(positions.map((v, i) => i % 3 === 2 ? v + offset : v), positions.length);
			row.localIdBuffer.fill(1, size);

			const {door} = openBuilding(row, 0, size, () => 0);

			expect(door.z).toBeCloseTo(offset > 0 ? 100 : 106);
		}
	});
});
