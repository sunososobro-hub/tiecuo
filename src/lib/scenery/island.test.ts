// The files of tools/map/island through the same code as in the game (#1031)
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {buildFromPolygon: (): null => null}}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: (x: number, y: number, zoom: number): Promise<ArrayBuffer> => mockGetTile('map', zoom, x, y)
}));

import * as fs from "fs";
import {PMTiles} from "pmtiles";
import TerrainHeightLoaderBitmap from "~/app/terrain/TerrainHeightLoaderBitmap";
import EarthworksMap, {getFirstCell} from "~/lib/earthworks/EarthworksMap";
import {CellSize, getCornerWeights} from "~/lib/earthworks/grid";
import MathUtils from "~/lib/math/MathUtils";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {hasIslandMap, isOnIslandTile, IslandStart, showIsland, toDegrees, toIsland, toMap, wantsIsland} from "./island";
import IslandHeights, {FineZoom, overlay, unpack} from "./islandHeights";

const Folder = `${__dirname}/../../../tools/map/island`;
const archives = Object.fromEntries(['map', 'heights'].map(name => {
	const data = fs.readFileSync(`${Folder}/${name}.pmtiles`);

	return [name, new PMTiles({
		getKey: (): string => name,
		getBytes: async (at, length): Promise<{data: ArrayBuffer}> => ({data: new Uint8Array(data.subarray(at, at + length)).buffer})
	})];
}));
const shape: {ring: {points: [number, number, number][]}; coast: [number, number, string][]} = JSON.parse(fs.readFileSync(`${Folder}/shape.json`, 'utf8'));

async function mockGetTile(name: string, zoom: number, x: number, y: number): Promise<ArrayBuffer | null> {
	return (await archives[name].getZxy(zoom, x, y))?.data ?? null;
}

const getTileAt = (x: number, z: number, zoom: number): [number, number] => {
	const at = toMap(x, z);
	const tile = MathUtils.meters2tile(at.x, at.z, zoom);

	return [Math.floor(tile.x), Math.floor(tile.y)];
};

let fine: IslandHeights;

beforeAll(async () => {
	fine = await IslandHeights.load((zoom, x, y) => mockGetTile('heights', zoom, x, y));
});
afterEach(() => showIsland(false));

const landAt = (x: number, z: number): number | null => {
	const at = toMap(x, z);

	return fine.getLand(at.x, at.z);
};

test('its own meters and those of the map, there and back', () => {
	for (const [x, z] of [[60, -950], [-1290, -700], [980, 252]]) {
		const there = toMap(x, z);
		const back = toIsland(there.x, there.z);
		const {lat, lon} = toDegrees(x, z);
		const same = MathUtils.degrees2meters(lat, lon);

		expect(Math.hypot(back.x - x, back.z - z)).toBeLessThan(0.001);
		expect(Math.hypot(same.x - there.x, same.y - there.z)).toBeLessThan(0.01);
	}

	expect(toDegrees(60, -950).lat).toBeCloseTo(22.36, 8);
	expect(toDegrees(60, -950).lon).toBeCloseTo(120.44, 8);
});

test('only the scenery mode has it, and only its own tiles', () => {
	const [x, y] = getTileAt(0, 0, 16);

	expect(hasIslandMap(x, y, 16)).toBe(false);
	showIsland(true);
	expect(hasIslandMap(x, y, 16)).toBe(true);
	expect(hasIslandMap(...getTileAt(0, 0, 13), 13)).toBe(true);
	// that one holds 小琉球 and the coast of Taiwan as well
	expect(hasIslandMap(...getTileAt(0, 0, 9), 9)).toBe(false);
	expect(wantsIsland('?mode=relax&nostats=1')).toBe(true);
	expect(wantsIsland('?mode=infect')).toBe(false);
	expect(wantsIsland('')).toBe(false);
});

test('小琉球 and the coast of Taiwan keep their own heights, roads and houses', async () => {
	showIsland(true);

	// 白沙尾, 美人洞, the east end of 小琉球 and its south; 東港, 枋寮
	for (const [lat, lon] of [[22.354, 120.382], [22.354, 120.369], [22.345, 120.3915], [22.325, 120.365], [22.465, 120.444], [22.366, 120.593]]) {
		for (const zoom of [13, 14, 15, 16]) {
			const {x, y} = MathUtils.degrees2tile(lat, lon, zoom);

			expect(hasIslandMap(Math.floor(x), Math.floor(y), zoom)).toBe(false);
		}

		const at = MathUtils.degrees2meters(lat, lon);

		expect(fine.getLand(at.x, at.y)).toBeNull();

		// the tiles of heights are shared with the island at most in part: there the file has nothing
		for (const zoom of [9, 12]) {
			const {x, y} = MathUtils.degrees2tile(lat, lon, zoom);
			const tile = await mockGetTile('heights', zoom, Math.floor(x), Math.floor(y));

			if (tile) {
				expect(unpack(tile)[Math.floor(y % 1 * 512) * 512 + Math.floor(x % 1 * 512)]).toBe(0);
			}
		}
	}
});

test('the island is put into the heights of the survey, and nothing else of them changes', async () => {
	const [x, y] = getTileAt(60, -950, 12);
	const values = unpack(await mockGetTile('heights', 12, x, y));
	const mixed = overlay(new Float32Array(512 * 512).fill(1234), values);

	expect(values.reduce((a, b) => Math.max(a, b)) / 50 - 100).toBeGreaterThan(670);
	expect(mixed.every((height, i) => values[i] === 0 ? height === 1234 : height >= 0 && height < 690)).toBe(true);
	expect(values.filter(value => value === 0).length).toBeGreaterThan(values.length * 0.9);
});

test('the finer heights: the peak, the sea floor, nothing beyond', () => {
	const east = [30, 60, 100, 140].map(out => toMap(970 + out, -1100)).map(({x, z}) => fine.getFloor(x, z));
	const far = toMap(-1800, -700);

	expect(landAt(60, -950)).toBeCloseTo(682, 0);
	expect(east.every(height => height < -1.9 && height > -6.1)).toBe(true);
	expect(landAt(-1330, -700)).toBe(0);
	expect(fine.getLand(far.x, far.z)).toBeNull();
	expect(landAt(...Object.values(toIsland(...(Object.values(toMap(72.5, 108)) as [number, number]))) as [number, number])).toBeGreaterThan(1);
	expect(MathUtils.degrees2meters(IslandStart.lat, IslandStart.lon).y).toBeCloseTo(toMap(72.5, 108).z, 1);
});

describe('the ground of the game', () => {
	const map = new EarthworksMap();
	const bitmaps = new Map<string, TerrainHeightLoaderBitmap>();

	/** As `TerrainHeightProvider.getLandHeight`: on the triangles of the corners 38 m apart */
	const getCoarse = (x: number, z: number): number => {
		const [atX, atZ] = [x / CellSize, z / CellSize];
		const [cornerX, cornerZ] = [Math.floor(atX), Math.floor(atZ)];
		const corner = (cx: number, cz: number): number => {
			const [column, row] = [cz + 2 ** 19, 2 ** 19 - cx - 1];

			return bitmaps.get(`${column >> 8},${row >> 8}`)?.fetchNearest(column & 255, row & 255) ?? 0;
		};

		return getCornerWeights(cornerX, cornerZ, atX - cornerX, atZ - cornerZ)
			.reduce((sum, weight, i) => sum + weight * corner(cornerX + (i & 1), cornerZ + (i >> 1)), 0);
	};

	async function load(x: number, y: number): Promise<Tile3DFeatureCollection> {
		const offset = MathUtils.tile2meters(x, y + 1, 16);
		const ask = (getHeight: (px: number, pz: number) => number) => async (positions: Float64Array): Promise<Float64Array> =>
			Float64Array.from({length: positions.length / 2}, (_, i) => getHeight(positions[i * 2] + offset.x, positions[i * 2 + 1] + offset.y));

		return new Tile3DFromVectorProvider({
			overpassEndpoint: "", hasEarthworks: true, isForestDense: true,
			heightPromise: ask(getCoarse), finePromise: ask((px, pz) => fine.getLand(px, pz) ?? NaN)
		}).getCollection({x, y, zoom: 16});
	}

	const groundAt = (x: number, z: number): number => {
		const at = toMap(x, z);

		return getCoarse(at.x, at.z) + map.getChange(at.x, at.z) / MathUtils.getMercatorScaleFactor(22.36);
	};
	const loaded = new Set<string>();

	beforeAll(async () => {
		showIsland(true);

		for (let x = -2; x < 2; x++) {
			for (let y = -2; y < 2; y++) {
				const [tileX, tileY] = getTileAt(0, -900, 12).map((v, i) => v + [x, y][i]);
				const tile = await mockGetTile('heights', 12, tileX, tileY);

				if (tile) {
					bitmaps.set(`${tileX},${tileY}`, new TerrainHeightLoaderBitmap(overlay(new Float32Array(512 * 512), unpack(tile)), 512, 512).downscale());
				}
			}
		}

		// the harbor, the west coast and the top
		for (const [x, z] of [[72, 108], [-1220, -650], [-1290, -700], [60, -950], [20, -1010]]) {
			const [tileX, tileY] = getTileAt(x, z, 16);

			if (loaded.has(`${tileX},${tileY}`)) {
				continue;
			}

			const {earthworks} = await load(tileX, tileY);

			loaded.add(`${tileX},${tileY}`);
			map.add(earthworks, ...getFirstCell(tileX, tileY));
		}
	}, 120000);

	const isLoaded = (x: number, z: number): boolean => loaded.has(getTileAt(x, z, 16).join());

	it('is as high as the island where nothing is built', () => {
		expect(Math.abs(groundAt(60, -950) - landAt(60, -950))).toBeLessThan(0.05);
		expect(Math.abs(groundAt(20, -1010) - landAt(20, -1010))).toBeLessThan(0.1);
		// the grid of 38 m alone is far off up here
		const top = toMap(60, -950);
		expect(Math.abs(getCoarse(top.x, top.z) - landAt(60, -950))).toBeGreaterThan(0.5);
	});

	it('carries the road around the island', () => {
		let length = 0;

		shape.ring.points.forEach(([ax, az, ay], i) => {
			const [bx, bz, by] = shape.ring.points[(i + 1) % shape.ring.points.length];

			for (let t = 0; t < 1; t += 0.1) {
				const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];

				if (isLoaded(x, z)) {
					// the quay is 2 m high, and beside the water the shore has a say
					expect(Math.abs(groundAt(x, z) - ay - (by - ay) * t)).toBeLessThan(0.7);
					length += Math.hypot(bx - ax, bz - az) / 10;
				}
			}
		});

		expect(length).toBeGreaterThan(600);
	});

	it('goes down to the sea on the west coast', () => {
		expect(isLoaded(-1290, -700)).toBe(true);
		expect(groundAt(-1310, -700)).toBeLessThan(0);
		expect(groundAt(-1310, -700)).toBeGreaterThan(-0.5);
	});
});
