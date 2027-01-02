// The files of tools/map/island through the same code as in the game (#1031)
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: (x: number, y: number, zoom: number): Promise<ArrayBuffer> => mockGetTile('map', zoom, x, y)
}));

import * as fs from "fs";
import {PMTiles} from "pmtiles";
import TerrainHeightProvider from "~/app/terrain/TerrainHeightProvider";
import MathUtils from "~/lib/math/MathUtils";
import getMapmoor from "~/lib/mapmoor";
import type {ExtraLand} from "../../../mapmoor/terrain";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import vectorReader from "~/lib/tile-processing/vector/providers/vectorReader";
import {Area, AreaNames, getFloor, LandFiles, readLands, setPaving} from "./town";
import {hasIslandMap, Island, IslandRise, IslandScale, IslandStart, isOnIslandTile, showIsland, toDegrees, toIsland, toMap, wantsIsland} from "./island";

const Areas: Area[] = AreaNames.map(name => JSON.parse(fs.readFileSync(`${__dirname}/../../resources/reserved/town/${name}.json`, 'utf8')));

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

let fine: ExtraLand;

beforeAll(async () => {
	fine = getMapmoor().createExtraLand({...Island, getHeightTile: (zoom, x, y) => mockGetTile('heights', zoom, x, y)});
	await fine.loadFine();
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

	// mapmoor puts its heights at the very same place
	expect(fine.scale).toBe(IslandScale);

	for (const [x, z] of [[60, -950], [-1290, -700], [980, 252], [72.5, 108]]) {
		const at = toMap(x, z);

		expect([fine.toMap(x, z), fine.toOwn(at.x, at.z), fine.toDegrees(x, z)]).toEqual([at, toIsland(at.x, at.z), toDegrees(x, z)]);

		for (const zoom of [9, 12, 13, 16]) {
			const [tileX, tileY] = getTileAt(x, z, zoom);

			for (const step of [-3, -1, 0, 1, 3]) {
				expect(fine.isOnTile(tileX + step, tileY, zoom)).toBe(isOnIslandTile(tileX + step, tileY, zoom));
				expect(fine.isOnTile(tileX, tileY + step, zoom)).toBe(isOnIslandTile(tileX, tileY + step, zoom));
			}
		}
	}

	expect(toDegrees(60, -950).lat).toBeCloseTo(22.36, 8);
	expect(toDegrees(60, -950).lon).toBeCloseTo(120.44, 8);
});

test('what stands on the mountain is as high as the ground there is drawn', () => {
	for (const [x, z] of [[60, -950], [0, -50], [-300, -1000], [150, -1180]]) {
		expect(IslandRise).toBeCloseTo(MathUtils.getMercatorScaleFactorForTile(...getTileAt(x, z, 12), 12), 10);
	}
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
			const mixed = await fine.addTo(new Float32Array(512 * 512).fill(1234), Math.floor(x), Math.floor(y), zoom);

			expect(mixed[Math.floor(y % 1 * 512) * 512 + Math.floor(x % 1 * 512)]).toBe(1234);
		}
	}
});

test('the island is put into the heights of the survey, and nothing else of them changes', async () => {
	const [x, y] = getTileAt(60, -950, 12);
	const mixed = await fine.addTo(new Float32Array(512 * 512).fill(1234), x, y, 12);
	const own = mixed.filter(height => height !== 1234);

	expect(own.reduce((a, b) => Math.max(a, b))).toBeGreaterThan(670);
	expect(own.every(height => height >= 0 && height < 690)).toBe(true);
	expect(own.length).toBeGreaterThan(0);
	expect(own.length).toBeLessThan(mixed.length * 0.1);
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

test('its map gives the road around it, and neither the quay nor the path: the town has its own (#1194)', async () => {
	showIsland(true);

	const [x, y] = getTileAt(0, 20, 16);
	const {polylines, areas} = await vectorReader.getCollection({x, y, zoom: 16});

	expect(polylines.some(({descriptor}) => descriptor.pathType === 'roadway')).toBe(true);
	expect(polylines.some(({descriptor}) => descriptor.pathType === 'footway')).toBe(false);
	expect(areas.some(({descriptor}) => descriptor.type.startsWith('harbour'))).toBe(false);
});

describe('the ground of the game', () => {
	Areas.filter(area => area.paved).forEach(area => setPaving(area, new Uint8Array(fs.readFileSync(`${__dirname}/../../resources/reserved/town/${area.paved.file}`)).buffer));

	const map = getMapmoor().createEarthworksMap();
	const heights = new TerrainHeightProvider(12, 13, {
		fetchHeights: (x, y, zoom): Promise<Float32Array> => fine.addTo(new Float32Array(512 * 512), x, y, zoom), keepsFullSize: false
	});
	const town = readLands(LandFiles.map(name => new Uint8Array(fs.readFileSync(`${__dirname}/../../resources/reserved/town/${name}`)).buffer));
	/** The grid of 38 m */
	const getCoarse = (x: number, z: number): number => heights.getLandHeight(x, z, false);

	async function load(x: number, y: number): Promise<Tile3DFeatureCollection> {
		const offset = MathUtils.tile2meters(x, y + 1, 16);
		const ask = (getHeight: (px: number, pz: number) => number) => async (positions: Float64Array): Promise<Float64Array> =>
			Float64Array.from({length: positions.length / 2}, (_, i) => getHeight(positions[i * 2] + offset.x, positions[i * 2 + 1] + offset.y));

		return new Tile3DFromVectorProvider({
			overpassEndpoint: "", hasEarthworks: true, isForestDense: true,
			heightPromise: ask(getCoarse), finePromise: ask((px, pz) => fine.getLand(px, pz) ?? NaN), ownLand: town
		}).getCollection({x, y, zoom: 16});
	}

	const groundAt = (x: number, z: number): number => {
		const at = toMap(x, z);

		return getCoarse(at.x, at.z) + map.getChange(at.x, at.z) / MathUtils.getMercatorScaleFactor(22.36);
	};
	const loaded = new Set<string>();

	beforeAll(async () => {
		showIsland(true);

		heights.setFallbackState(false);

		const [middleX, middleY] = getTileAt(0, -900, 12);
		const asked = [-2, -1, 0, 1].flatMap(x => [-2, -1, 0, 1].map(y => heights.heightLoader.getOrLoadTile(middleX + x, middleY + y, 12, map)));
		const timer = setInterval(() => heights.update(), 1);

		await Promise.all(asked);
		clearInterval(timer);

		const trail = Areas.flatMap(({ways = [], laid}) => laid ? [] : ways.flatMap(({line}) => line.map(([x, z]) => [x, z])));

		// the harbor, the west coast, the top, the town and the trail up the mountain
		for (const [x, z] of [...trail, ...[-60, 60].flatMap(x => [-80, 20, 140].map(z => [x, z])), [72, 108], [-1220, -650], [-1290, -700], [60, -950], [20, -1010]]) {
			const [tileX, tileY] = getTileAt(x, z, 16);

			if (loaded.has(`${tileX},${tileY}`)) {
				continue;
			}

			const {earthworks} = await load(tileX, tileY);

			loaded.add(`${tileX},${tileY}`);
			map.add(earthworks, ...getMapmoor().getFirstCell(tileX, tileY));
		}
	}, 120000);

	const isLoaded = (x: number, z: number): boolean => loaded.has(getTileAt(x, z, 16).join());

	it('is as high as the island where nothing is built', () => {
		// west of the land of the trail
		const places = [[-400, -1000], [-420, -900], [-380, -760]];

		places.forEach(([x, z]) => {
			expect(isLoaded(x, z)).toBe(true);
			expect(Math.abs(groundAt(x, z) - landAt(x, z))).toBeLessThan(0.1);
		});

		// the grid of 38 m alone is far off up here
		expect(Math.max(...places.map(([x, z]) => Math.abs(getCoarse(toMap(x, z).x, toMap(x, z).z) - landAt(x, z))))).toBeGreaterThan(0.5);
	});

	it('is levelled for the terrace on the top, whose edge has no drop but the one of the mountain (#1194)', () => {
		expect(groundAt(60, -950)).toBeGreaterThan(676.5);
		expect(groundAt(60, -950)).toBeLessThan(677.9);
	});

	it('has the ground of the town, below all that is paved there (#1194)', () => {
		for (const area of Areas.filter(({under}) => !under)) {
			const [x0, z0, x1, z1] = area.box;
			const over: string[] = [];

			// the trail is narrow in a wide area
			const step = area.ways ? 0.8 : 0.5;

			for (let x = x0; x <= x1; x += step) {
				for (let z = z0; z <= z1; z += step) {
					const floor = getFloor(area, x, z);

					if (floor !== null && groundAt(x, z) > floor) {
						over.push(`${x}, ${z}: ${(groundAt(x, z) - floor).toFixed(2)}`);
					}
				}
			}

			expect(over).toEqual([]);
		}

		// the street, up from the road round the island
		for (const [x, z] of [[-14.6, 140], [-7.5, 126], [9.7, 104.6], [-7.5, 76.6], [11.4, 48], [5, 31]]) {
			const at = toMap(x, z);

			expect(Math.abs(groundAt(x, z) - town(at.x, at.z))).toBeLessThan(0.6);
		}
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
