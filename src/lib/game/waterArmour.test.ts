import getMapmoor from "~/lib/mapmoor";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ProjectedTextures as T} from "~/lib/tile-processing/tile3d/textures";
import {isDeepWater, stepByWater} from "./water";

const getWaterMap = (projected: any[], isBelowWall?: (x: number, z: number) => boolean): Uint8Array =>
	getMapmoor().getWaterMap({projected, isBelowWall, materialNumbers: ShoreNumbers});

const {stampArmour, readWaterMap, readWallWater} = getMapmoor();

// The tetrapods keep everybody out of where they lie (#1069). A breakwater on land at x < 300, the sea beyond it
const Size = 611.4962158203125;
const corners = (x0: number, z0: number, x1: number, z1: number): number[][] => [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]];
const sea = {
	zIndex: ZIndexMap.Water,
	positionBuffer: new Float32Array(corners(300, -20, Size + 20, Size + 20).flatMap(([x, z]) => [x, 0, z])),
	normalBuffer: new Float32Array(18).map((_, i) => i % 3 === 1 ? 1 : 0),
	uvBuffer: new Float32Array(12).fill(1),
	textureIdBuffer: new Uint8Array(6).fill(T.Water)
};
const getMap = (): Uint8Array => getWaterMap([sea], () => false);
/** As `WalkCollision.isDeep`, one unit to a meter */
const isDeep = (map: Uint8Array) => (x: number, z: number): boolean => readWaterMap(map, x, z) &&
	(readWallWater(map, x, z) || isDeepWater((px, pz) => readWaterMap(map, px, pz), x, z, 1));
/** A row of tetrapods along the wall, as `stackArmour` lays them */
const row = (x: number, radius: number): {x: number; z: number; radius: number}[] =>
	Array.from({length: 40}, (_, i) => ({x, z: 200 + i * 2.3, radius}));

describe("water with tetrapods in it (mapmoor's `stampArmour`)", () => {
	it("should keep everybody out of the shallow water where tetrapods lie", () => {
		const map = getMap();

		// within reach of the bank one wades
		expect(isDeep(map)(300.6, 250)).toBe(false);
		expect(stampArmour(map, row(301.5, 1), Size)).toBeGreaterThan(40);
		expect(isDeep(map)(300.6, 250)).toBe(true);
		// a step off the breakwater into them is not taken: at most along the wall
		expect(stepByWater({x: 299, z: 250}, {x: 301, z: 250}, isDeep(map)).x).toBeLessThan(300);
		// beyond the row, the water is as it was
		expect(readWallWater(map, 310, 250)).toBe(false);
		expect(readWallWater(map, 301.5, 150)).toBe(false);
	});

	it("should leave the top of the breakwater and the land as they were", () => {
		const map = getMap();

		stampArmour(map, row(300.3, 2), Size);

		for (let z = 195; z < 300; z += 0.25) {
			expect(readWaterMap(map, 299.5, z)).toBe(false);
			expect(readWallWater(map, 299.5, z)).toBe(false);
			expect(isDeep(map)(299.5, z)).toBe(false);
		}
	});

	it("should leave no gap between pieces of the row to slip through", () => {
		const map = getMap();

		// the smallest tetrapods, 2.3 m apart
		stampArmour(map, row(302, 0.71 * 1.45), Size);

		for (let z = 200; z < 200 + 39 * 2.3; z += 0.1) {
			expect(readWallWater(map, 302, z)).toBe(true);
		}
	});

	it("should let whoever lands among them walk out", () => {
		const map = getMap();

		stampArmour(map, row(301.5, 1), Size);
		expect(stepByWater({x: 301.5, z: 250}, {x: 299, z: 250}, isDeep(map))).toEqual({x: 299, z: 250});
	});

	it("should do nothing without water, or without a map of water below walls", () => {
		const single = getWaterMap([sea]);
		const copy = single.slice();

		expect(stampArmour(null, row(301.5, 1), Size)).toBe(0);
		expect(stampArmour(single, row(301.5, 1), Size)).toBe(0);
		expect(single).toEqual(copy);
		expect(stampArmour(getMap(), [], Size)).toBe(0);
	});

	it("should stay on the tile at its edges", () => {
		const map = getMap();

		expect(() => stampArmour(map, [{x: Size - 0.2, z: Size - 0.2, radius: 3}, {x: 301, z: 0.1, radius: 3}], Size)).not.toThrow();
		expect(readWallWater(map, Size - 0.1, Size - 0.1)).toBe(true);
		expect(map.length).toBe(getMap().length);
	});
});
