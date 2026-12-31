// A harbour of the real map (#780), on both sides of the edge between two tiles: the same code as in the game, with the
// heights of the survey at the corners of its grid. Tiles: our own map of 2026-12-28, © OpenStreetMap contributors (ODbL),
// buildings also from Overture (CC BY 4.0). Heights: 內政部 20 m DTM, 21 x 21 corners from two cells south-west of the tile
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {buildFromPolygon: (): null => null}}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const {existsSync, readFileSync} = jest.requireActual("fs");
		const file = `${__dirname}/${x}_${y}.pbf`;

		if (!existsSync(file)) {
			return null;
		}

		const data = readFileSync(file);

		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import * as fs from "fs";
import {QuayTop} from "~/lib/earthworks/coast";
import EarthworksMap, {getFirstCell} from "~/lib/earthworks/EarthworksMap";
import {CellSize, getCornerWeights, TileCells} from "~/lib/earthworks/grid";
import MathUtils from "~/lib/math/MathUtils";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import type {TileRoad} from "~/lib/tile-processing/tile3d/hooks";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {SeaLevelFlag} from "~/lib/tile-processing/tile3d/seaSurface";

type Height = (x: number, z: number) => number;

const Y = 28591;
const Tiles = [54682, 54683];
const Size = CellSize * TileCells;
const scale = MathUtils.getMercatorScaleFactorForTile(Tiles[0], Y, 16);
const Side = TileCells + 5;
/** Driveways and field tracks may be as steep as they like */
const SmallRoads = ['service', 'track'];

function getLand(x: number): Height {
	const heights: number[] = JSON.parse(fs.readFileSync(`${__dirname}/${x}_${Y}.json`, "utf8"));

	return (px, pz) => {
		const [a, b] = [px, pz].map(v => Math.max(-2, Math.min(Side - 3 - 1e-6, v / CellSize)));
		const [i, j] = [Math.floor(a), Math.floor(b)];
		const at = (i + 2) * Side + j + 2;
		const weights = getCornerWeights(i, j, a - i, b - j);

		return weights[0] * heights[at] + weights[1] * heights[at + Side] + weights[2] * heights[at + 1] + weights[3] * heights[at + Side + 1];
	};
}

async function load(x: number, hasEarthworks: boolean): Promise<{tile: Tile3DFeatureCollection; roads: TileRoad[]}> {
	const land = getLand(x);
	let roads: TileRoad[] = [];
	const tile = await new Tile3DFromVectorProvider({
		overpassEndpoint: "", hasEarthworks, isForestDense: true,
		heightPromise: async positions => Float64Array.from({length: positions.length / 2}, (_, i) => land(positions[i * 2], positions[i * 2 + 1])),
		hooks: {packRoads: (all): Float32Array => {
			roads = all.filter(({roadClass}) => !SmallRoads.includes(roadClass));

			return new Float32Array(0);
		}}
	}).getCollection({x, y: Y, zoom: 16});

	return {tile, roads};
}

/** Above the sea, meters */
function getGround(x: number, {earthworks}: Tile3DFeatureCollection): Height {
	const works = new EarthworksMap();
	const [cellX, cellZ] = getFirstCell(x, Y);
	const land = getLand(x);

	works.add(earthworks, cellX, cellZ);

	return (px, pz) => land(px, pz) + works.getChange(px + cellX * CellSize, pz + cellZ * CellSize) / scale;
}

const isInTile = (x: number, z: number): boolean => x > 1 && z > 1 && x < Size - 1 && z < Size - 1;
const getLowest = (position: Float32Array, k: number): number => position.filter((_, i) => i % 3 === k).reduce((a, b) => Math.min(a, b), Infinity);

describe("A harbour of the real map", () => {
	const known: {x: number; roads: TileRoad[]; tile: Tile3DFeatureCollection; before: Tile3DFeatureCollection; ground: Height; land: Height}[] = [];

	beforeAll(async () => {
		// The skeleton of a roof is left out here, that is said for each one
		jest.spyOn(console, "error").mockImplementation(() => null);
		jest.spyOn(console, "warn").mockImplementation(() => null);

		for (const x of Tiles) {
			const {tile, roads} = await load(x, true);

			known.push({x, roads, tile, before: (await load(x, false)).tile, ground: getGround(x, tile), land: getLand(x)});
		}
	}, 120000);

	afterAll(() => jest.restoreAllMocks());

	it("should have all its water at one height, where the survey has meters of difference", () => {
		const [now, natural]: number[][] = [[], []];

		for (const {tile, land} of known) {
			for (const {positionBuffer: p} of tile.projected) {
				for (let i = 0; i < p.length; i += 3) {
					if (p[i + 1] > SeaLevelFlag / 2) {
						now.push(p[i + 1] - SeaLevelFlag);
						natural.push(land(p[i], p[i + 2]));
					}
				}
			}
		}

		expect(now.length).toBeGreaterThan(5000);
		expect(now.every(height => height === 0)).toBe(true);
		expect(natural.reduce((a, b) => Math.max(a, b))).toBeGreaterThan(3);
	});

	it("should have its quays level, above the water, and with a wall", () => {
		const off: number[] = [];

		for (const {tile, ground} of known) {
			for (const {positionBuffer: p} of tile.hugging.filter(({positionBuffer}) => getLowest(positionBuffer, 1) < -QuayTop)) {
				for (let i = 0; i < p.length; i += 3) {
					off.push(Math.abs(ground(p[i], p[i + 2]) - QuayTop));
				}
			}
		}

		expect(off.length).toBeGreaterThan(500);
		// But for the ends, where it goes over into the rocks
		expect(off.filter(value => value > 0.05).length / off.length).toBeLessThan(0.02);
	});

	it("should have bollards on its quays and tyres on their walls", () => {
		for (const [type, height] of [["bollard", QuayTop], ["tyreFender", QuayTop - 1.25]] as [string, number][]) {
			const off = known.flatMap(({tile}) => {
				return tile.instances.filter(({instanceType}) => instanceType === type).map(({y}) => Math.abs(y / scale - height));
			});

			console.log(type, off.length, off.filter(value => value > 0.05).length);
			expect(off.length).toBeGreaterThan(20);
			expect(off.filter(value => value > 0.05).length / off.length).toBeLessThan(0.05);
		}
	});

	it("should have no step between the tiles", () => {
		const [west, east] = known;

		for (let x = 1; x < Size; x += 3.1) {
			expect(west.ground(x, Size)).toBeCloseTo(east.ground(x, 0), 1);
		}
	});

	it("should have roads one can drive on, down to the quay", () => {
		expect(known.some(({roads}) => roads.length > 0)).toBe(true);

		for (const {roads, ground, land} of known) {
			for (const {points} of roads) {
				for (let i = 1; i < points.length; i++) {
					const [a, b] = [points[i - 1], points[i]];
					const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
					const at = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

					for (let along = 0; along + 4 < length; along += 4) {
						const [p, q] = [at(along / length), at((along + 4) / length)];

						if (isInTile(...p) && isInTile(...q)) {
							const getSlope = (height: Height): number => Math.abs(height(...q) - height(...p)) / 4 * scale;

							// Some lanes up the hill are as steep as that by themselves
							expect(getSlope(ground)).toBeLessThan(Math.max(0.25, getSlope(land) + 0.05));
						}
					}
				}
			}
		}
	});

	it("should have its houses as deep in the ground as they were", () => {
		for (const {tile, before, ground, land} of known) {
			const getGaps = ({extruded}: Tile3DFeatureCollection, height: Height): Map<string, number> => new Map(extruded.map(({positionBuffer: p}) => {
				let lowest = Infinity;

				for (let i = 0; i < p.length; i += 3) {
					lowest = Math.min(lowest, height(p[i], p[i + 2]));
				}

				return [`${p[0].toFixed(1)},${p[2].toFixed(1)}`, getLowest(p, 1) / scale - lowest];
			}));
			const old = getGaps(before, land);

			for (const [house, gap] of getGaps(tile, ground)) {
				// Not above the ground, or no more than it was: canopies and upper parts hang there by right
				expect(gap).toBeLessThan(Math.max(0, old.get(house) ?? 0) + 0.3);
			}
		}
	});
});
