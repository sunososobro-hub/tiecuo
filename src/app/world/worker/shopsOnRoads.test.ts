// Shops on the real tiles of the road scan (tile3d/roadScan), as the game places them. Tiles: © OpenStreetMap contributors (ODbL)
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {buildFromPolygon: (): null => null}}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const data = jest.requireActual("fs").readFileSync(`src/lib/tile-processing/tile3d/roadScan/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import {getGameParams} from "./gameHooks";
import {isOnRoad, unpackRoads} from "~/lib/game/traffic";
import {ShopKinds, ShopOrder} from "~/lib/game/shopKinds";
import placeShop, {getHouseFootprint, isTouching, readFootprint, ShopSpot} from "~/lib/game/shopPlacing";
import MathUtils from "~/lib/math/MathUtils";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

const provider = new Tile3DFromVectorProvider({
	...getGameParams(false),
	overpassEndpoint: '',
	heightPromise: async (p): Promise<Float64Array> => new Float64Array(p.length / 2)
});

// Roofs that need the straight skeleton are left out here; the builder says so for each one
beforeAll(() => {
	(<const>['log', 'warn', 'error']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

// Every kind of shop building (#243) at every tenth building, whatever is really there: not on a road, not in one another
it.each(['54821_28082', '54882_28049', '54894_28055'])('no shop stands on a road: %s', async tile => {
	const [x, y] = tile.split('_').map(Number);
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
	const {instances, extruded, roads} = await provider.getCollection({x, y, zoom: 16});
	const lines = unpackRoads(roads);
	const buildings = extruded
		.map((e, i) => readFootprint(String(i), e.positionBuffer, 0, e.positionBuffer.length / 3, scale))
		.concat(instances.filter(i => /^house\d+$/.test(i.instanceType)).map((h, i) => (
			getHouseFootprint(`house${i}`, h.x, h.y, h.z, h.rotation, HouseWidth * scale, HouseDepth * scale, 10 * scale)
		)))
		.filter(Boolean);
	const taken: ShopSpot[] = [];
	let tried = 0;

	buildings.forEach((b, i) => {
		if (i % 10 > 0) {
			return;
		}

		const kind = ShopOrder[i / 10 % ShopOrder.length];
		const spot = placeShop((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, ShopKinds[kind], {buildings, roads: lines, scale}, taken);

		tried++;

		if (!spot) {
			return;
		}

		expect(taken.some(other => isTouching(other, spot))).toBe(false);
		taken.push(spot);

		// The pavement of a shop in a wall ends where the road begins
		for (const across of [-1, -0.5, 0, 0.5, 1]) {
			const [fx, fz] = [Math.sin(spot.rotation), Math.cos(spot.rotation)];

			expect(isOnRoad(lines, spot.x + fz * across * spot.half + fx * spot.edge, spot.z - fx * across * spot.half + fz * spot.edge)).toBe(false);
		}
	});

	expect(taken.length).toBeGreaterThan(tried / 2);
}, 120000);
