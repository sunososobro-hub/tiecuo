// Nothing stands on a road (#267): real tiles of a few fixed places go through the same code as in the game, and every
// instance is measured against the roads here, apart from the code under test. Tiles: our own map of 2026-12-26,
// © OpenStreetMap contributors (ODbL), buildings also from Overture (CC BY 4.0). Add a tile with the z16 x_y in its name
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {buildFromPolygon: (): null => null}}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const data = jest.requireActual("fs").readFileSync(`${__dirname}/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import * as fs from "fs";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import PBFVectorFeatureProvider from "~/lib/tile-processing/vector/providers/PBFVectorFeatureProvider";
import MathUtils from "~/lib/math/MathUtils";
import {isOnRoad, unpackRoads} from "~/lib/game/traffic";
import {ShopKinds, ShopOrder} from "~/lib/game/shopKinds";
import placeShop, {getHouseFootprint, isTouching, readFootprint, ShopSpot} from "~/lib/game/shopPlacing";
import {HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {RoadRank} from "~/lib/game/cars";

/** On roads by right, as the ticket says, or not standing on the ground */
const Allowed = /^(wire|house|shopSign|scooter)/;
const Places: Record<string, string> = {
	'54821_28082': 'test area, Yangmei', '54882_28049': 'Luzhou', '54886_28054': 'betel palms by the Tamsui river',
	'54894_28055': 'bus stops, Taipei', '54735_28238': 'hydrants, Taichung', '54736_28236': 'hydrants, Taichung'
};

async function getRoadTest(x: number, y: number, carRoads: Float32Array): Promise<(px: number, pz: number) => number> {
	const size = MathUtils.getTileSizeInMeters(16);
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
	const map = await new PBFVectorFeatureProvider().getCollection({x, y, zoom: 16});
	// The roads of the map as they come, and the car roads as they are drawn (widened streets)
	const lines = unpackRoads(carRoads).concat(map.polylines
		.filter(p => p.descriptor.pathType === 'roadway')
		.map(p => ({
			points: p.nodes.map(n => <[number, number]>[size - n.y, n.x]),
			half: p.descriptor.width / 2 * scale,
			oneway: false,
			rank: RoadRank.Lane
		})));

	/** How deep inside a road, metres */
	return (px, pz) => Math.max(0, ...lines.flatMap(({points, half}) => points.slice(1).map(([bx, bz], i) => {
		const [ax, az] = points[i];
		const [dx, dz] = [bx - ax, bz - az];
		const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));

		return (half - Math.hypot(ax + dx * t - px, az + dz * t - pz)) / scale;
	})));
}

const provider = new Tile3DFromVectorProvider({
	overpassEndpoint: '',
	heightPromise: async (p): Promise<Float64Array> => new Float64Array(p.length / 2)
});

// Roofs that need the straight skeleton are left out here; the builder says so for each one
beforeAll(() => {
	(<const>['log', 'warn', 'error']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

it('has a tile for every place', () => {
	const tiles = fs.readdirSync(__dirname).filter(f => f.endsWith('.pbf')).map(f => f.replace('.pbf', ''));
	expect(tiles.sort()).toEqual(Object.keys(Places).sort());
});

it.each(Object.entries(Places))('nothing stands on a road: %s %s', async tile => {
	const [x, y] = tile.split('_').map(Number);
	const {instances, roads} = await provider.getCollection({x, y, zoom: 16});
	const depth = await getRoadTest(x, y, roads);
	const offenders = instances
		.filter(i => !Allowed.test(i.instanceType) && depth(i.x, i.z) > 0.05)
		.map(i => `${i.instanceType} at ${Math.round(i.x)},${Math.round(i.z)}`);

	expect(instances.length).toBeGreaterThan(0);
	expect(offenders).toEqual([]);
}, 120000);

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
