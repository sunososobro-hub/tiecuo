import {describe, expect, it} from "@jest/globals";
import MathUtils from "~/lib/math/MathUtils";
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";
import {useDoor} from "~/app/world/interiors/doors";
import cutDoorway from "~/app/objects/models/cutDoorway";
import {GLBGeometry} from "~/app/objects/models/parseGLB";
import {ArcadeDepth, HouseDepth, HouseDoorway, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

const Radius = 0.4;
const {x: originX, y: originZ} = MathUtils.degrees2meters(24.9137, 121.1457);
const Scale = MathUtils.getMercatorScaleFactor(24.9137);
const Turn = 0.7;
const Count = 5;
const Ground = 20;

/** Five houses in the trial area, far apart, all turned and standing on a level of 20 m */
function createWorld(): {tile: CollisionTile; collision: WalkCollision; toWorld: (i: number, x: number, z: number) => [number, number]} {
	const houses = Array.from({length: Count}, (_, i) => [50 + i * 20, Ground, 100, Scale, Turn]);
	const tile: CollisionTile = {
		position: {x: originX, z: originZ},
		extrudedMesh: {positions: new Float32Array(0)},
		interiors: [],
		instanceBuffers: new Map([['house3', {rawLOD0: new Float32Array(houses.flat())}]])
	};
	const [sin, cos] = [Math.sin(Turn) * Scale, Math.cos(Turn) * Scale];

	return {
		tile,
		collision: new WalkCollision(() => [tile], 611),
		toWorld: (i, x, z) => [originX + houses[i][0] + cos * x + sin * z, originZ + 100 - sin * x + cos * z]
	};
}

function openAll({collision, toWorld}: ReturnType<typeof createWorld>): void {
	for (let i = 0; i < Count; i++) {
		collision.openNear(...toWorld(i, 0, 2), () => Ground);
	}
}

describe('a townhouse made of parts', () => {
	const world = createWorld();
	openAll(world);
	const {tile, collision, toWorld} = world;

	/** Walks from one point of the house towards another, in house coordinates */
	const walk = (i: number, from: [number, number], to: [number, number]): {x: number; z: number} => {
		let [x, z] = toWorld(i, ...from);
		const [x1, z1] = toWorld(i, ...to);
		const steps = 80;
		const [dx, dz] = [(x1 - x) / steps, (z1 - z) / steps];

		for (let k = 0; k < steps; k++) {
			({x, z} = collision.push(x + dx, z + dz, Ground, Radius));
		}

		return {x, z};
	};
	const doorX = (HouseDoorway.left + HouseDoorway.right) / 2;
	const openDoors = (): void => collision.getDoors(tile).forEach(({state}) => state.isOpen = true);

	it('is shut until its door is opened, and again after it is shut', () => {
		const {state} = collision.findDoor(...toWorld(0, doorX, -ArcadeDepth + 0.8));
		const [x, z] = toWorld(0, doorX, -ArcadeDepth - 2);
		const getDistance = (): number => {
			const end = walk(0, [doorX, 1], [doorX, -ArcadeDepth - 2]);

			return Math.hypot(end.x - x, end.z - z);
		};

		expect(collision.findDoor(...toWorld(0, doorX, 2))).toBeNull();
		expect(getDistance()).toBeGreaterThan(1.8);
		state.isLocked = false;
		useDoor(state);
		expect(getDistance()).toBeLessThan(0.6);
		useDoor(state);
		expect(getDistance()).toBeGreaterThan(1.8);
	});

	it('is walked into through its door, in every house', () => {
		openDoors();

		for (let i = 0; i < Count; i++) {
			const end = walk(i, [doorX, 1], [doorX, -ArcadeDepth - 2]);
			const [x, z] = toWorld(i, doorX, -ArcadeDepth - 2);

			expect(Math.hypot(end.x - x, end.z - z)).toBeLessThan(0.6);
			expect(collision.getFloorHeight(end.x, end.z, Ground)).toBeCloseTo(Ground + 0.15 * Scale);
		}
	});

	it('is stood on, not under, where the ground falls away below it', () => {
		const [x, z] = toWorld(0, 0, -1);

		expect(collision.getFloorHeight(x, z, Ground - 2.5)).toBeCloseTo(Ground + 0.15 * Scale);
	});

	it('is shut beside the door, and at the back', () => {
		for (const [from, to, line] of [
			[[1, 1], [1, -8], -ArcadeDepth], [[0, -HouseDepth - 3], [0, -8], -HouseDepth]
		] as [[number, number], [number, number], number][]) {
			const end = walk(0, from, to);
			const [x, z] = toWorld(0, from[0], line);

			expect(Math.hypot(end.x - x, end.z - z)).toBeCloseTo(Radius, 1);
		}
	});

	it('gives every house its own furniture, inside the walls and the same the next time', () => {
		const again = createWorld();
		openAll(again);

		expect(tile.interiors).toHaveLength(Count);
		expect(again.tile.interiors).toEqual(tile.interiors);
		expect(new Set(tile.interiors.map(o => o.furniture.map(f => f.model).join())).size).toBe(Count);

		for (const [i, {furniture}] of tile.interiors.entries()) {
			const [cx, cz] = [toWorld(i, 0, 0)[0] - originX, toWorld(i, 0, 0)[1] - originZ];

			expect(furniture.length).toBeGreaterThan(0);

			for (const [x, z] of furniture.flatMap(f => f.corners)) {
				const localX = ((x - cx) * Math.cos(Turn) - (z - cz) * Math.sin(Turn)) / Scale;
				const localZ = ((x - cx) * Math.sin(Turn) + (z - cz) * Math.cos(Turn)) / Scale;

				expect(Math.abs(localX)).toBeLessThan(HouseWidth / 2 - 0.1);
				expect(localZ).toBeLessThan(-ArcadeDepth - 0.2);
				expect(localZ).toBeGreaterThan(-HouseDepth + 0.12);
			}
		}
	});
});

describe('what the room has already', () => {
	const world = createWorld();
	openAll(world);

	it('keeps furniture off the stairs, and nobody walks through them', () => {
		for (const [i, {furniture}] of world.tile.interiors.entries()) {
			const [cx, cz] = [world.toWorld(i, 0, 0)[0] - originX, world.toWorld(i, 0, 0)[1] - originZ];

			for (const {corners} of furniture) {
				const [x, z] = [0, 1].map(k => (corners[0][k] + corners[2][k]) / 2);
				const localX = ((x - cx) * Math.cos(Turn) - (z - cz) * Math.sin(Turn)) / Scale;
				const localZ = ((x - cx) * Math.sin(Turn) + (z - cz) * Math.cos(Turn)) / Scale;

				expect(localX < -1.26 && localZ > -10.52 && localZ < -6.87).toBe(false);
			}
		}

		let [x, z] = world.toWorld(0, 0, -8);
		const [endX, endZ] = world.toWorld(0, -1.8, -8);

		for (let k = 0; k < 40; k++) {
			({x, z} = world.collision.push(x + (endX - x) / 10, z + (endZ - z) / 10, Ground, Radius));
		}

		expect(Math.hypot(x - endX, z - endZ) / Scale).toBeGreaterThan(0.8);
	});
});

describe('cutDoorway', () => {
	it('takes out exactly the doorway', () => {
		const corners = [[-2, 0, 0], [2, 0, 0], [2, 3, 0], [-2, 3, 0]];
		const sheet = {
			position: new Float32Array(corners.flat()), normal: new Float32Array(corners.flatMap(() => [0, 0, 1])),
			color: new Float32Array(12).fill(1), uv: new Float32Array(8), tint: new Uint8Array(4).fill(1),
			indices: new Uint32Array([0, 1, 2, 0, 2, 3]), parts: []
		} as GLBGeometry;
		const {position, indices, tint} = cutDoorway(sheet, -1, 0.5, 2);
		let area = 0;

		for (let i = 0; i < indices.length; i += 3) {
			const [a, b, c] = [0, 1, 2].map(k => position.subarray(indices[i + k] * 3));

			// Positive: still facing the same way
			area += ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
		}

		expect(area).toBeCloseTo(4 * 3 - 1.5 * 2);
		expect(tint.every(t => t === 1)).toBe(true);
	});
});
