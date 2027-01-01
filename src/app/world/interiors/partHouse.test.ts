import {describe, expect, it} from "@jest/globals";
import MathUtils from "~/lib/math/MathUtils";
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";
import {useDoor} from "~/app/world/interiors/doors";
import {createShutterState, moveShutter, PassLift, useShutter} from "~/app/world/interiors/shutters";
import {ArcadeDepth, HouseDepth, HouseDoorway, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

const Radius = 0.4;
const {x: originX, y: originZ} = MathUtils.degrees2meters(24.9137, 121.1457);
const Scale = MathUtils.getMercatorScaleFactor(24.9137);
const Turn = 0.7;
const Count = 5;
const Ground = 20;
const doorMiddle = (HouseDoorway.left + HouseDoorway.right) / 2;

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
	const doorX = doorMiddle;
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

describe('the roll-up shutter', () => {
	const world = createWorld();
	openAll(world);
	const {collision, tile, toWorld} = world;
	const [door] = collision.getDoors(tile);
	const {shutter, state} = door;
	/** Where somebody ends up who walks in to the right of the small door */
	const walkIn = (): number => {
		let [x, z] = toWorld(0, 0.8, -ArcadeDepth + 1.5);
		const [endX, endZ] = toWorld(0, 0.8, -ArcadeDepth - 0.9);

		for (let i = 0; i < 60; i++) {
			({x, z} = collision.push(x + (endX - x) / 10, z + (endZ - z) / 10, Ground, Radius));
		}

		return Math.hypot(x - endX, z - endZ);
	};
	const move = (seconds: number, isBlocked: boolean = false): void => {
		for (let t = 0; t < seconds; t += 0.05) {
			moveShutter(shutter, state, 0.05, isBlocked);
		}
	};

	it('is taken hold of beside its small door, from both sides', () => {
		for (const side of [0.8, -0.8]) {
			expect(collision.findHandle(...toWorld(0, 0.9, -ArcadeDepth + side))).toMatchObject({door, isShutter: true});
			expect(collision.findHandle(...toWorld(0, doorMiddle, -ArcadeDepth + side))).toMatchObject({door, isShutter: false});
		}

		expect(collision.findHandle(...toWorld(0, 0.9, 1))).toBeNull();
	});

	it('only shakes while the house is locked', () => {
		state.isLocked = true;
		expect(useShutter(shutter, state)).toBe('rattle');
		move(3);
		expect(shutter.lift).toBe(0);
		expect(walkIn()).toBeGreaterThan(0.5);
	});

	it('goes up with its small door, and one walks in below it', () => {
		state.isLocked = false;
		state.isOpen = true;
		state.swing = 1;
		expect(useShutter(shutter, state)).toBe('roll');
		// The small door has to be shut before
		move(1);
		expect([shutter.lift, state.isOpen]).toEqual([0, false]);
		state.swing = 0;
		move(1);
		expect(walkIn()).toBeGreaterThan(0.5);
		move(3);
		expect(shutter.lift).toBe(1);
		expect(walkIn()).toBeLessThan(0.05);
		expect(collision.findHandle(...toWorld(0, doorMiddle, -ArcadeDepth + 0.8))).toMatchObject({door, isShutter: true});
		expect(collision.getHeadroom(...toWorld(0, 0.8, -ArcadeDepth - 0.1), Ground)).toBeGreaterThan(Ground + 2.2);
	});

	it('does not come down on somebody', () => {
		useShutter(shutter, state);
		move(4, true);
		expect(shutter.lift).toBe(PassLift);
		move(3);
		expect(shutter.lift).toBe(0);
		expect(walkIn()).toBeGreaterThan(0.5);
	});

	it('hangs half way where a shop was left like that, until it is used', () => {
		const half = createShutterState(true, 0);

		moveShutter(half, state, 10, false);
		expect(half.lift).toBeGreaterThan(0.2);
		// It is not locked then, whatever is said of the house
		expect(useShutter(half, {...state, isLocked: true})).toBe('roll');
		moveShutter(half, state, 10, false);
		expect(half.lift).toBe(1);
		useShutter(half, state);
		moveShutter(half, state, 10, false);
		expect(half.lift).toBe(0);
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
