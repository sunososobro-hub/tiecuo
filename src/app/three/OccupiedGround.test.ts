// Nothing that stands upright reaches over what takes up room on the ground (mapmoor#102): on a real tile, and ditch by ditch
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const data = jest.requireActual("fs").readFileSync(`src/lib/tile-processing/tile3d/roadScan/${x}_${y}.pbf`);

		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import * as fs from "fs";
import Config from "~/app/Config";
import type Tile from "~/app/objects/Tile";
import parseGLB from "~/app/objects/models/parseGLB";
import BankGrowth from "~/app/three/bankGrowth";
import ForestParts, {BankLayers} from "~/app/three/forestParts";
import {getBladeReach, getGrowth, groundHash, GroundIndex, GroundPiece} from "~/app/three/grassLand";
import LandCover, {drawLand, finish} from "~/app/three/landCover";
import OccupiedGround, {getReaches, keepClear} from "~/app/three/OccupiedGround";
import getMapmoor from "~/lib/mapmoor";
import MathUtils from "~/lib/math/MathUtils";
import {Tile3DFeaturesToBuffersConverter} from "~/lib/tile-processing/tile3d/buffers/Tile3DFeaturesToBuffersConverter";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {DitchFlag} from "~/lib/tile-processing/tile3d/shoreNumbers";
import {ProjectedTextures as T} from "~/lib/tile-processing/tile3d/textures";

const {TileSize} = Config;
/** At the equator a meter is a map unit */
const fakeTile = (trenches: Float32Array = null, row: number = 0): Tile => (
	{position: {x: row * TileSize, z: 0}, trenches, localId: row} as unknown as Tile
);
const ask = (tile: Tile, ground: GroundPiece[], isFloor = (): boolean => false): OccupiedGround => {
	const occupied = new OccupiedGround(isFloor);

	occupied.add(tile, ground);
	occupied.prepare(tile);

	return occupied;
};
/** One triangle of a square from (10, 10) to (20, 20) */
const piece = (id: number, v: number = 0): GroundPiece => ({
	position: new Float32Array([10, 0, 10, 20, 0, 10, 10, 0, 20]),
	uv: new Float32Array([-0.3, v, 0.5, v, 0.5, v]),
	normalId: new Uint8Array([0, 0, 0, id, 0, 0, 0, id, 0, 0, 0, id])
});
/** Of the rim of a trench, outside of its opening: `RimBeyond` of mapmoor */
const RimBeyond = 0.15;
const trench = new Float32Array([100, 100, 110, 100, 100, 110]);

beforeAll(() => {
	(<const>['log', 'warn', 'error']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

describe('one thing on the ground', () => {
	test('other water, other ground and paint keep nothing off', () => {
		for (const ground of [piece(T.Shore, 0.5), piece(T.Grass, DitchFlag), piece(T.RedPaint)]) {
			expect(ask(fakeTile(), [ground]).mayStand('grass', 12, 12, 0.3)).toBe(true);
		}
	});

	test.each([['flat strip of a ditch', piece(T.Shore, DitchFlag)], ['drain cover', piece(T.DrainGrate)], ['manhole', piece(T.Manhole)]])(
		'%s: a blade keeps off by its reach', (_name, ground) => {
			const occupied = ask(fakeTile(), [ground]);

			expect(occupied.mayStand('grass', 11, 11, 0)).toBe(false);
			expect(occupied.mayStand('grass', 15, 9.8, 0.3)).toBe(false);
			expect(occupied.mayStand('grass', 15, 9.6, 0.3)).toBe(true);
		}
	);

	test('a trench: its rim beyond the opening as well, and plants of the banks leave more room', () => {
		const occupied = ask(fakeTile(trench), []);

		expect(occupied.mayStand('grass', 105, 100 - RimBeyond - 0.29, 0.3)).toBe(false);
		expect(occupied.mayStand('grass', 105, 100 - RimBeyond - 0.31, 0.3)).toBe(true);
		expect(occupied.mayStand('bankPlant', 105, 100 - RimBeyond - 0.8, 0.3)).toBe(false);
		expect(occupied.mayStand('bankPlant', 105, 100 - RimBeyond - 0.95, 0.3)).toBe(true);
	});

	test('what lies in the next tile counts too, and a floor only in its own', () => {
		const occupied = ask(fakeTile(new Float32Array([0, 100, 5, 100, 0, 110])), []);
		const next = fakeTile(null, -1);

		occupied.add(next, []);
		occupied.prepare(next);
		expect(occupied.mayStand('grass', -0.3, 102, 0.3)).toBe(false);
		expect(occupied.mayStand('grass', -0.6, 102, 0.3)).toBe(true);

		const house = ask(fakeTile(), [], () => true);

		expect(house.mayStand('grass', 50, 50, 0.3)).toBe(false);
		expect(house.mayStand('grass', -0.1, 50, 0.3)).toBe(true);
		house.remove(fakeTile());
	});

	test('a tile is looked through when there is time, once', () => {
		const waiting: (() => void)[] = [];
		const occupied = new OccupiedGround(() => false, work => waiting.push(work));
		const tile = fakeTile();

		occupied.add(tile, [piece(T.Manhole)]);
		expect(occupied.isPrepared(tile)).toBe(false);
		expect(occupied.isPrepared(tile)).toBe(false);
		expect(waiting).toHaveLength(1);
		waiting[0]();
		expect(occupied.isPrepared(tile)).toBe(true);
		expect(occupied.mayStand('grass', 11, 11, 0)).toBe(false);
	});

	test('a fixture nobody had thought of needs a footprint and a line in the table: who scatters stays as it is', () => {
		const none: number = null;
		const rules = {meterBox: {grass: 0, bankPlant: 0, bankStone: 0, weedClump: 0, woodPlant: 0, litter: none, mark: none, spawn: none}};
		const box = getMapmoor().createOccupied({scale: 1, pieces: [piece(T.Concrete)], getOccupant: () => 'meterBox', rules});
		const grow: BankLayers['big'] = () => [{kind: 'bank_grass_a', x: 11, y: 0, z: 11, scale: 1}, {kind: 'bank_grass_a', x: 30, y: 0, z: 30, scale: 1}];
		const layers = keepClear({big: grow, under: grow}, 'bankPlant', {bank_grass_a: 0.9}, 0, box);

		expect(layers.under(0, 0, 50, 50).map(({x}) => x)).toEqual([30]);
		expect(layers.big(0, 0, 50, 50).map(({x}) => x)).toEqual([30]);
	});
});

describe('a real tile: Yangmei, 54821/28082', () => {
	const [x, y] = [54821, 28082];
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
	const tile = {
		// where the tile lies north to south counts for its scale
		position: {x: (2 ** 15 - y - 1) * TileSize, z: 0}, trenches: null as Float32Array, localId: 1
	} as unknown as Tile;
	let ground: GroundPiece[];
	let mask: Float32Array;
	let weeds: {x: number; z: number; scale?: number}[];
	let covers: number[][];
	let occupied: OccupiedGround;

	/** Meters from a place to the nearest cover, measured apart from the code under test */
	const getGap = (px: number, pz: number): number => Math.min(...covers.map(t => {
		if (Math.hypot(t[0] - px, t[1] - pz) > 8) {
			return Infinity;
		}

		const sides = [0, 2, 4].map(i => {
			const [ax, az, bx, bz] = [t[i], t[i + 1], t[(i + 2) % 6], t[(i + 3) % 6]];
			const [dx, dz] = [bx - ax, bz - az];
			const along = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));

			return {side: Math.sign(dx * (pz - az) - dz * (px - ax)), gap: Math.hypot(ax + dx * along - px, az + dz * along - pz)};
		});

		return Math.abs(sides.reduce((sum, {side}) => sum + side, 0)) === 3 ? 0 : Math.min(...sides.map(({gap}) => gap));
	}));

	beforeAll(async () => {
		const provider = new Tile3DFromVectorProvider({
			overpassEndpoint: '', heightPromise: async (p): Promise<Float64Array> => new Float64Array(p.length / 2), hooks: {}
		});
		const collection = await provider.getCollection({x, y, zoom: 16});
		const {projected, terrainMask} = Tile3DFeaturesToBuffersConverter.convert(collection);
		const normalId = new Uint8Array(projected.textureIdBuffer.length * 4);

		projected.textureIdBuffer.forEach((id, i) => normalId[i * 4 + 3] = id);
		ground = [{position: projected.positionBuffer, uv: projected.uvBuffer, normalId}];
		mask = terrainMask.positionBuffer;
		weeds = collection.instances.filter(({instanceType, scale: size}) => instanceType === 'shrubbery' && size < 0.5);
		covers = [];
		projected.textureIdBuffer.forEach((id, i) => {
			if (i % 3 === 0 && (id === MaterialNumbers.drain_grate || id === MaterialNumbers.manhole)) {
				covers.push([0, 1, 2].flatMap(j => [projected.positionBuffer[(i + j) * 3], projected.positionBuffer[(i + j) * 3 + 2]]));
			}
		});
		occupied = ask(tile, ground);
	}, 120000);

	test('has drain covers and manholes', () => {
		expect(covers.length).toBeGreaterThan(1000);
	});

	test('a cover is no hole in the road: plants of the banks took its rim for the edge', () => {
		const painted = ground.map(part => ({...part, normalId: part.normalId.map((value, i) => (
			i % 4 === 3 && (value === T.Manhole || value === T.DrainGrate) ? T.RoadPaint : value
		))}));

		expect(Buffer.compare(finish(drawLand(mask, ground)), finish(drawLand(mask, painted)))).toBe(0);
	});

	test('no blade of grass and no clump of weeds reaches over one', () => {
		const index = finish(GroundIndex.build(ground));
		let [kept, left] = [0, 0];

		for (let i = 0; i < 20000; i++) {
			const cover = covers[i % covers.length];
			const px = cover[0] + (groundHash(i, 1) - 0.5) * 3;
			const pz = cover[1] + (groundHash(i, 2) - 0.5) * 3;
			const lot = groundHash(i, 3);
			const {density, scale: size} = getGrowth(px, pz, index.getTexture(px, pz, px, pz), 1, () => true, lot);

			if (density > lot) {
				const reach = getBladeReach(size) * scale;

				if (occupied.mayStand('grass', px + tile.position.x, pz, reach)) {
					kept++;
					expect(getGap(px, pz)).toBeGreaterThan(reach - 1e-3);
				} else {
					left++;
				}
			}
		}

		expect(kept).toBeGreaterThan(100);
		expect(left).toBeGreaterThan(100);

		// half of the 7.4 m of the cluster
		for (const weed of weeds) {
			expect(getGap(weed.x, weed.z)).toBeGreaterThan(weed.scale * 3.7);
		}
	}, 60000);

	describe.each([['level land', 0], ['a slope', 0.4]])('beside the roads on %s', (_name, rise) => {
		const height = (_x: number, z: number): number => z * rise;
		const load = (kind: string): any => {
			const data = fs.readFileSync(`src/resources/library/plants/${kind.startsWith('bank') ? 'bank' : 'forest'}/${kind}.glb`);
			const {position} = parseGLB(data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer);

			return {getAttribute: () => ({array: position})};
		};
		const kinds = ['bank_grass_a', 'bank_grass_b', 'bank_grass_c', 'bank_sweep', 'shrub_wild', 'fern_clump', 'weed_flower'];

		test('no plant reaches over a cover, and none stands in the road', () => {
			const land = new LandCover(height);

			land.setTile(TileSize / 2, TileSize / 2, 1, finish(drawLand(mask, ground)));

			const growth = new BankGrowth(land, height, () => false);
			const all = ForestParts.bankRules({
				seed: 297, tuft: 0.48, height, cover: (px, pz) => growth.getCover(px, pz), edge: (px, pz) => land.getRoadDistance(px, pz)
			}).plants;
			const reaches = getReaches(Object.fromEntries(kinds.map(kind => [kind, [load(kind)]])));
			const own = {mayStand: (kind: 'bankPlant', px: number, pz: number, reach: number): boolean => occupied.mayStand(kind, px + tile.position.x, pz, reach)};
			const clear = keepClear(all, 'bankPlant', reaches, 0.06, own as OccupiedGround);
			const count = (layers: BankLayers): ReturnType<BankLayers['big']> => covers.filter((_, i) => i % 60 === 0).flatMap(([px, pz]) => {
				land.getState(px, pz, 0);
				[-4, 4].forEach(dx => [-4, 4].forEach(dz => land.getState(px + dx, pz + dz, 0)));

				return [layers.big, layers.young, layers.under].flatMap(grow => grow(px - 4, pz - 4, px + 4, pz + 4));
			});
			const plants = count(clear).filter(({kind}) => kinds.includes(kind));

			for (const {kind, x: px, z: pz, scale: size} of plants) {
				expect(getGap(px, pz)).toBeGreaterThan(reaches[kind] * size - 1e-3);
			}

			if (rise === 0) {
				expect(count(all)).toHaveLength(0);
			} else {
				expect(plants.length).toBeGreaterThan(100);
				expect(count(all).length).toBeGreaterThan(plants.length);
			}
		}, 120000);
	});
});
