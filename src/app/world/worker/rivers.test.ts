// A whole real tile with a river of ten meters on flat land, Zhunan (mapmoor#214): the water, the ground below it, what stops a car and who can wade are
// one and the same. © OpenStreetMap contributors (ODbL)
jest.mock("~/resources/config.json", () => {
	const real = jest.requireActual("~/resources/config.json");

	return {...real, __esModule: true, default: real};
});
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const fs = jest.requireActual("fs");
		const file = `${__dirname}/riverTile/${x}_${y}.pbf`;

		if (!fs.existsSync(file)) {
			return null;
		}

		const data = fs.readFileSync(file);

		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import WalkCollision, {type CollisionTile} from "~/app/controls/WalkCollision";
import {getGameParams} from "./gameHooks";
import getRiverRules from "~/app/world/riverRules";
import getMapmoor from "~/lib/mapmoor";
import MathUtils from "~/lib/math/MathUtils";
import type Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {NarrowRiverFlag, RiverLevelFlag, ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";

const [x, y] = [54772, 28133];
const TileSize = 611.4962158203125;
const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
/** Meters: it leans, so the water on it would lean too */
const land = (px: number, pz: number): number => 20 + px * 0.004 - pz * 0.006;
const make = (search: string): Promise<Tile3DFeatureCollection> => new Tile3DFromVectorProvider({
	overpassEndpoint: '', hasEarthworks: true, rivers: getRiverRules(search),
	heightPromise: async (at): Promise<Float64Array> => Float64Array.from({length: at.length / 2}, (_, i) => land(at[i * 2], at[i * 2 + 1])), ...getGameParams(false)
}).getCollection({x, y, zoom: 16});
let low: Tile3DFeatureCollection, flat: Tile3DFeatureCollection;

beforeAll(async () => {
	[low, flat] = [await make(''), await make('?riverlevel=0')];
}, 120000);

/** Corners of the water that has a height of its own, and that in meters */
const getLevelled = ({projected}: Tile3DFeatureCollection): [x: number, z: number, height: number][] => projected.flatMap(({positionBuffer: p, textureIdBuffer: ids}) =>
	Array.from(ids).flatMap((id, i): [number, number, number][] => id === ShoreNumbers.shore && p[i * 3 + 1] > RiverLevelFlag / 2 ?
		[[p[i * 3], p[i * 3 + 2], (p[i * 3 + 1] - Math.round(p[i * 3 + 1] / 10000) * 10000) / scale]] : []));

it('lies lower than the land all along, and only where it is asked for', () => {
	const levelled = getLevelled(low).filter(([px, pz]) => Math.min(px, pz) > 0 && Math.max(px, pz) < TileSize);

	expect(getLevelled(flat)).toEqual([]);
	expect(levelled.length).toBeGreaterThan(1000);
	expect(Math.min(...levelled.map(([px, pz, height]) => land(px, pz) - height))).toBeGreaterThan(0.9);
	expect(low.projected.some(({positionBuffer: p}) => p.some((v, i) => i % 3 === 1 && v > NarrowRiverFlag))).toBe(true);
	// No sea comes with it
	expect(low.sea).toBeNull();
	expect(low.instances.some(({instanceType}) => instanceType === 'bollard')).toBe(false);
});

it('has the ground below it, and no road is lower for that', () => {
	const map = getMapmoor().createEarthworksMap(), before = getMapmoor().createEarthworksMap();
	const levelled = getLevelled(low).filter(([px, pz]) => Math.min(px, pz) > 20 && Math.max(px, pz) < TileSize - 20);

	map.add(low.earthworks, 0, 0);
	before.add(flat.earthworks ?? {index: new Int16Array(18 ** 2).fill(-1), blocks: new Float32Array(0)}, 0, 0);

	const {readWaterMap} = getMapmoor();
	const inWater = levelled.filter(([px, pz]) => [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => readWaterMap(low.water, px + dx, pz + dz)));

	expect(inWater.length).toBeGreaterThan(300);
	expect(inWater.filter(([px, pz, height]) => land(px, pz) + map.getChange(px, pz) / scale > height + 0.02).length / inWater.length).toBeLessThan(0.03);

	// The middle of every road on the ground that is not near the edge: as high with the river as without
	const roads = low.projected.filter(({textureIdBuffer: ids}) => ids[0] === MaterialNumbers.asphalt).flatMap(({positionBuffer: p}) =>
		Array.from({length: p.length / 9}, (_, i): [number, number] => [(p[i * 9] + p[i * 9 + 3] + p[i * 9 + 6]) / 3, (p[i * 9 + 2] + p[i * 9 + 5] + p[i * 9 + 8]) / 3]))
		.filter(([px, pz]) => Math.min(px, pz) > 20 && Math.max(px, pz) < TileSize - 20);

	expect(roads.length).toBeGreaterThan(100);
	expect(Math.max(...roads.map(([px, pz]) => Math.abs(map.getChange(px, pz) - before.getChange(px, pz)) / scale))).toBeLessThan(0.05);
});

it('is deep right from a wall, so that no car goes on, and those walls have a railing one runs into beside a road', () => {
	const {x: px, y: pz} = MathUtils.tile2meters(x, y + 1, 16);
	const collision = new WalkCollision(() => [<CollisionTile>{
		position: {x: px, z: pz}, extrudedMesh: {positions: new Float32Array(0)}, instanceBuffers: new Map(), isBuildingVisible: () => true,
		water: low.water, seaWalls: low.seaWalls
	}], TileSize);

	expect(low.seaWalls.length).toBeGreaterThan(flat.seaWalls?.length ?? 0);

	// From the middle of a railing one way or the other there is deep water
	const faces = Array.from({length: low.seaWalls.length / 6}, (_, i) => low.seaWalls.subarray(i * 6, i * 6 + 6))
		.filter(([ax, az, bx, bz]) => Math.hypot(bx - ax, bz - az) > 4 && Math.min(ax, az, bx, bz) > 5 && Math.max(ax, az, bx, bz) < TileSize - 5);
	const isBesideWater = ([ax, az, bx, bz]: Float32Array): boolean => {
		const length = Math.hypot(bx - ax, bz - az), [nx, nz] = [-(bz - az) / length, (bx - ax) / length];

		return [-2, 2].some(off => collision.isDeep((ax + bx) / 2 + nx * off + px, (az + bz) / 2 + nz * off + pz));
	};

	expect(faces.length).toBeGreaterThan(3);
	expect(faces.filter(isBesideWater).length / faces.length).toBeGreaterThan(0.8);
});
