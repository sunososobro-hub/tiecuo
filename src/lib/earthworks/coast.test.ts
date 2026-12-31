import Coast, {CoastSource, QuayTop} from "./coast";
import {CellSize, TileCells} from "./grid";
import {Rings} from "./seaShare";
import getQuayWalls from "~/lib/tile-processing/tile3d/quayWalls";
import levelSea, {reachWalls, SeaLevelFlag} from "~/lib/tile-processing/tile3d/seaSurface";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

// The shore itself is tested in mapmoor (test/coast.test.ts there): these are what the game still builds along it

const Size = CellSize * TileCells;
const scale = 1.1;
const box = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

/** The sea in the south, a basin cut 120 m into the land, and a survey that knows of neither: a slope up to the north */
const shoreAt = 250;
const basin = box(shoreAt - 60, 200, shoreAt + 120, 330);
const sea: Rings = [[
	[-Size, -Size], [shoreAt, -Size], [shoreAt, 200], [shoreAt + 120, 200], [shoreAt + 120, 330], [shoreAt, 330], [shoreAt, 2 * Size], [-Size, 2 * Size]
]];
const hill = (x: number): number => Math.max(0, x - 180) * 0.025 * scale;
const make = (change: Partial<CoastSource> = {}): Coast => Coast.create({
	water: sea, basins: [basin], ports: [], decks: [], getNatural: hill, scale, ...change
});

test('walls stand along the quay only, from under the water up to a curb, and look at the water', () => {
	const coast = make();
	const {positionBuffer, normalBuffer} = getQuayWalls(coast, Size, scale);
	let [low, high] = [Infinity, -Infinity];

	for (let i = 0; i < positionBuffer.length; i += 3) {
		const [x, y, z] = positionBuffer.subarray(i, i + 3);

		low = Math.min(low, y);
		high = Math.max(high, y);
		expect(x).toBeGreaterThan(shoreAt - 5);
		expect(z).toBeGreaterThan(190);
		expect(z).toBeLessThan(340);

		// the first triangle of the wall itself
		if (y < 0 && i % 18 < 9) {
			const [nx, , nz] = normalBuffer.subarray(i, i + 3);
			const middle = positionBuffer.subarray(Math.floor(i / 9) * 9, Math.floor(i / 9) * 9 + 9);

			expect(coast.isWater((middle[0] + middle[3]) / 2 + nx, (middle[2] + middle[5]) / 2 + nz)).toBe(true);
		}
	}

	expect(low).toBeLessThan(-QuayTop * scale);
	expect(high).toBeCloseTo(0.2 * scale, 5);
});

test('the sea is laid level, a pond stays on the ground', () => {
	const coast = make({water: [...sea, box(500, 400, 540, 440)]});
	const water = (points: number[]): Parameters<typeof levelSea>[0][0] => ({
		positionBuffer: new Float32Array(points), normalBuffer: new Float32Array([0.3, 1, 0, 0.3, 1, 0, 0.3, 1, 0]),
		uvBuffer: new Float32Array(6).fill(5), textureIdBuffer: new Uint8Array(3).fill(ProjectedTextures.Water)
	});
	const [here, pond] = [water([100, 0, 100, 240, 0, 100, 240, 0, 300]), water([500, 0, 400, 540, 0, 400, 540, 0, 440])];

	levelSea([here, pond], coast);
	expect([1, 4, 7].map(i => here.positionBuffer[i])).toEqual([SeaLevelFlag, SeaLevelFlag, SeaLevelFlag]);
	expect(here.normalBuffer[0]).toBe(0);
	expect([1, 4, 7].map(i => pond.positionBuffer[i])).toEqual([0, 0, 0]);

	// two meters behind the wall of the basin, and two meters up a beach
	const [wall, beach] = [water([300, 0, 332, 320, 0, 332, 320, 0, 326]), water([252, 0, 40, 252, 0, 60, 246, 0, 50])];

	for (const {uvBuffer, textureIdBuffer} of [wall, beach]) {
		textureIdBuffer.fill(ProjectedTextures.Shore);
		uvBuffer.set([-2, 0, -2, 0, 4, 0]);
	}

	levelSea([wall, beach], coast);
	reachWalls([wall, beach], coast);
	expect([0, 2, 4].map(i => wall.uvBuffer[i] > 0)).toEqual([true, true, true]);
	expect([0, 2, 4].map(i => beach.uvBuffer[i] > 0)).toEqual([false, false, true]);
});
