import {describe, expect, it} from "@jest/globals";
import WalkCollision, {CollisionTile} from "./WalkCollision";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import type {Vertex} from "~/app/world/interiors/openBuilding";
import getMapmoor from "~/lib/mapmoor";

const getWaterMap = (projected: any[], isBelowWall?: (x: number, z: number) => boolean): Uint8Array =>
	getMapmoor().getWaterMap({projected, isBelowWall, materialNumbers: ShoreNumbers});

// One house at (100, 100) facing +z, on flat ground at height 0: front wall of the lot z = 100, back z = 88
const tile: CollisionTile = {
	position: {x: 1000, z: 2000},
	extrudedMesh: {positions: new Float32Array([
		// An upright 10 m wall of a mapped building, along x = 200
		200, 0, 100, 200, 0, 120, 200, 10, 120,
		200, 0, 100, 200, 10, 120, 200, 10, 100
	])},
	instanceBuffers: new Map([['house0', {rawLOD0: new Float32Array([100, 0, 100, 1, 0])}],
		['utilityPole', {rawLOD0: new Float32Array([300, 0, 100, 1, 0])}],
		// Turned a quarter: its length lies along x
		['scooter2', {rawLOD0: new Float32Array([400, 0, 100, 1, Math.PI / 2])}],
		['flowerPot', {rawLOD0: new Float32Array([500, 0, 100, 1, 0])}],
		// Two trees: six numbers each, the scale is the height of the picture
		['tree', {rawLOD0: new Float32Array([150, 0, 300, 5, 0, 2, 170, 0, 300, 6, 0, 3])}]
	])
};
const collision = new WalkCollision(() => [tile], 611);
const ground = (): number => 0;

/** Walks in steps of 0.25 m and returns where the person ends up */
function walk(x: number, z: number, dx: number, dz: number, steps: number): {x: number; z: number} {
	let point = {x, z};

	for (let i = 0; i < steps; i++) {
		point = collision.push(point.x + dx, point.z + dz, 0, 0.4);
	}

	return point;
}

describe('WalkCollision', () => {
	it('does not leave the person inside a wall when pushed into a corner', () => {
		// Two mapped walls that meet at (10, 10)
		const corner: CollisionTile = {
			position: {x: 0, z: 0},
			extrudedMesh: {positions: new Float32Array([
				10, 0, 0, 10, 0, 10, 10, 10, 10, 10, 0, 0, 10, 10, 10, 10, 10, 0,
				0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 0, 10, 10, 10, 10, 0, 10, 10
			])},
			instanceBuffers: new Map()
		};
		const walls = new WalkCollision(() => [corner], 611);
		let end = {x: 8, z: 8};

		for (let i = 0; i < 60; i++) {
			end = walls.push(end.x + 0.2, end.z + 0.2, 0, 0.4);
		}

		expect(end.x).toBeLessThanOrEqual(9.6 + 0.01);
		expect(end.z).toBeLessThanOrEqual(9.6 + 0.01);
	});

	it('pushes out a person standing dead centre on a wall line', () => {
		const end = collision.push(1200, 2110, 0, 0.4);

		expect(Math.abs(end.x - 1200)).toBeCloseTo(0.4, 3);
	});

	it('stops at the back wall of a house', () => {
		expect(walk(1100, 2080, 0, 0.25, 100).z).toBeCloseTo(2087.6, 3);
	});

	it('lets the person into the arcade, not further', () => {
		expect(walk(1100, 2105, 0, -0.25, 100).z).toBeCloseTo(2097.2, 3);
	});

	it('keeps out of the two columns of the arcade, and walks along behind them', () => {
		for (const x of [1097.91, 1102.09]) {
			expect(collision.push(x, 2100.25, 0, 0.4).z).toBeCloseTo(2100.4, 3);
		}

		expect(walk(1095, 2098.5, 0.25, 0, 40).x).toBeCloseTo(1105, 3);
	});

	it('stops at a wall of a mapped building and slides along it', () => {
		const end = walk(1195, 2105, 0.2, 0.1, 40);

		expect(end.x).toBeCloseTo(1199.6, 3);
		expect(end.z).toBeCloseTo(2109, 3);
	});

	it('lets a shot past a wall or over it, not through it', () => {
		const from = {x: 1190, y: 1.5, z: 2110};

		expect(collision.isClear(from, {x: 1210, y: 1, z: 2110})).toBe(false);
		expect(collision.isClear(from, {x: 1199, y: 1, z: 2110})).toBe(true);
		expect(collision.isClear({...from, z: 2125}, {x: 1210, y: 1, z: 2125})).toBe(true);
		expect(collision.isClear({...from, y: 12}, {x: 1210, y: 11, z: 2110})).toBe(true);
	});

	it('knows sun from shade: behind a wall, under a low and a high sun, in the arcade', () => {
		const low = {x: Math.cos(0.3), y: Math.sin(0.3), z: 0};
		const high = {x: Math.cos(1.4), y: Math.sin(1.4), z: 0};
		const at = {x: 1190, y: 1.2, z: 2110};

		expect(collision.isLit(at, low)).toBe(false);
		expect(collision.isLit(at, high)).toBe(true);
		// the other way there is nothing
		expect(collision.isLit(at, {...low, x: -low.x})).toBe(true);
		expect(collision.isLit(at, {x: 0, y: -1, z: 0})).toBe(false);

		// Under the front of the house: only a low sun shines in
		const arcade = {x: 1100, y: 1.2, z: 2098.5};

		expect(collision.isLit(arcade, {x: 0, y: high.y, z: high.x})).toBe(false);
		expect(collision.isLit(arcade, {x: 0, y: low.y, z: low.x})).toBe(true);
	});

	it('moves a click on a roof to the nearest open spot', () => {
		expect(collision.isIndoors(1100, 2094, 0)).toBe(true);

		const spot = collision.findOutdoors(1101, 2094, ground, 0.4);

		expect(collision.isIndoors(spot.x, spot.z, 0)).toBe(false);
		expect(Math.hypot(spot.x - 1101, spot.z - 2094)).toBeLessThan(2.5);
	});

	it('stops at a utility pole', () => {
		expect(walk(1300, 2105, 0, -0.25, 40).z).toBeCloseTo(2100.6, 3);
	});

	it('stops at a flower pot and at the trunk of every tree', () => {
		expect(walk(1500, 2105, 0, -0.25, 40).z).toBeCloseTo(2100.76, 3);
		expect(walk(1150, 2305, 0, -0.25, 40).z).toBeCloseTo(2300.6, 3);
		expect(walk(1170, 2305, 0, -0.25, 40).z).toBeCloseTo(2300.6, 3);
	});

	it('stops at the side and at the end of a parked scooter', () => {
		expect(walk(1400, 2105, 0, -0.25, 40).z).toBeCloseTo(2100.72, 3);
		expect(walk(1405, 2100, -0.25, 0, 40).x).toBeCloseTo(1401.26, 3);
	});

	it('walks into what is left of a building with a shop in it, onto the pavement of the shop and against its wall', () => {
		const wall = (z: number, y: number): number[] => [0, y, z, 20, y, z, 20, 10, z, 0, y, z, 20, 10, z, 0, 10, z];
		const vertices: Vertex[] = [];

		// Above the shop the front of the building is still there
		for (let i = 0, p = wall(10, 5); i < p.length; i += 3) {
			vertices.push({position: p.slice(i, i + 3), uv: [0, 0], normal: [0, 0, 1], color: [0, 0, 0], textureId: 0, localId: 0});
		}

		const town: CollisionTile = {
			position: {x: 0, z: 0},
			extrudedMesh: {positions: new Float32Array(wall(10, 0))},
			buildingOffsetMap: new Map([[7, [0, 6]]]),
			isBuildingVisible: () => !town.cutBuildings.has(7),
			instanceBuffers: new Map(),
			interiors: [],
			cutBuildings: new Map(),
			shopTriangles: [],
			shopFloors: []
		};
		const walls = new WalkCollision(() => [town], 611);
		const goIn = (): number => {
			let z = 15;

			for (let i = 0; i < 40; i++) {
				z = walls.push(10, z - 0.25, 0, 0.4).z;
			}

			return z;
		};

		expect(goIn()).toBeCloseTo(10.4, 3);
		expect(walls.getFloorHeight(10, 9, 0)).toBeNull();

		walls.rebuild(town, () => {
			town.cutBuildings.set(7, vertices);
			town.shopTriangles.push(new Float32Array(wall(8, 0)));
			town.shopFloors.push({floor: [[[0, 5], [20, 5], [20, 11]], [[0, 5], [20, 11], [0, 11]]], floorHeight: 0.5});
		});

		expect(goIn()).toBeCloseTo(8.4, 3);
		expect(walls.getFloorHeight(10, 9, 0)).toBe(0.5);
	});

	it('lets nobody walk into the sea, puts nobody down in it, and keeps the pier dry (#699)', () => {
		const sheet = (zIndex: number, id: number, x0: number, z0: number, x1: number, z1: number): any => ({
			zIndex,
			positionBuffer: new Float32Array([x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0]),
			normalBuffer: new Float32Array(18), uvBuffer: new Float32Array(12), textureIdBuffer: new Uint8Array(6).fill(id)
		});
		// at the equator, where a map unit is a metre
		const coast: CollisionTile = {
			position: {x: 0, z: 0}, extrudedMesh: {positions: new Float32Array(0)}, instanceBuffers: new Map(),
			water: getWaterMap([sheet(0, 0, 300, -20, 640, 640), sheet(20, 15, 200, 100, 640, 106)])
		};
		const shore = new WalkCollision(() => [coast], 611.4962);
		const go = (z: number): {x: number; z: number} => {
			let at = {x: 295, z};

			for (let i = 0; i < 200; i++) {
				at = shore.pushOnFoot(at, at.x + 0.2, at.z, 0, 0.4);
			}

			return at;
		};

		expect(go(300).x).toBeLessThan(303);
		expect(go(103).x).toBeCloseTo(335);
		expect(shore.isDeep(330, 300)).toBe(true);
		expect(shore.isDeep(330, 103)).toBe(false);
		expect(shore.findOutdoors(330, 300, ground, 0.4).x).toBeLessThanOrEqual(300.6);
		expect(shore.isWet(9000, 0)).toBe(false);
	});

	it('stops everybody at the edge of a quay, where the water is deep at once (#780)', () => {
		const sea: any = {
			zIndex: 0, positionBuffer: new Float32Array([300, 0, -20, 300, 0, 640, 640, 0, 640, 300, 0, -20, 640, 0, 640, 640, 0, -20]),
			normalBuffer: new Float32Array(18), uvBuffer: new Float32Array(12), textureIdBuffer: new Uint8Array(6)
		};
		const quay: CollisionTile = {
			position: {x: 0, z: 0}, extrudedMesh: {positions: new Float32Array(0)}, instanceBuffers: new Map(),
			water: getWaterMap([sea], (x, z) => x < 303 && z > 200)
		};
		const shore = new WalkCollision(() => [quay], 611.4962);
		const go = (z: number): number => {
			let at = {x: 295, z};

			for (let i = 0; i < 100; i++) {
				at = shore.pushOnFoot(at, at.x + 0.2, at.z, 0, 0.4);
			}

			return at.x;
		};

		expect(go(400)).toBeLessThan(300.7);
		// from a beach one may wade out a little
		expect(go(100)).toBeGreaterThan(301);
		expect(shore.isDeep(300.9, 400)).toBe(true);
		expect(shore.isDeep(300.9, 100)).toBe(false);
	});
});

describe('slits between houses (#910)', () => {
	// two walls along z from 10 to 20, `width` apart
	const slit = (width: number): WalkCollision => {
		const wall = (x: number): number[] => [x, 0, 10, x, 0, 20, x, 10, 20, x, 0, 10, x, 10, 20, x, 10, 10];
		const walls: CollisionTile = {
			position: {x: 0, z: 0},
			extrudedMesh: {positions: new Float32Array([...wall(100), ...wall(100 + width)])},
			instanceBuffers: new Map()
		};

		return new WalkCollision(() => [walls], 611);
	};
	const walkIn = (width: number, from: {x: number; z: number}, dx: number, dz: number, steps: number): {x: number; z: number} => {
		const town = slit(width);
		let at = from;

		for (let i = 0; i < steps; i++) {
			at = town.pushOnFoot(at, at.x + dx, at.z + dz, 0, 0.4);
		}

		return at;
	};

	it('does not take the person into a slit narrower than the body', () => {
		for (const width of [0.3, 0.6, 0.65]) {
			const {x, z} = walkIn(width, {x: 100 + width / 2, z: 8}, 0, 0.25, 40);

			// stopped at the mouth, or gone round the end of one of the walls
			expect(z < 10 || x < 100 || x > 100 + width).toBe(true);
		}
	});

	it('takes the person through a lane of the width of the body', () => {
		expect(walkIn(0.8, {x: 100.4, z: 8}, 0, 0.25, 40).z).toBeGreaterThan(17);
	});

	it('lets somebody who is already in a slit walk out', () => {
		expect(walkIn(0.5, {x: 100.25, z: 15}, 0, 0.25, 40).z).toBeGreaterThan(20);
	});
});
