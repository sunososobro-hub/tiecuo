// Nothing stands on a road (#267): real tiles of a few fixed places go through the same code as in the game, and every
// instance is measured against the roads here, apart from the code under test. Tiles: our own map of 2026-12-26,
// © OpenStreetMap contributors (ODbL), buildings also from Overture (CC BY 4.0). Add a tile with the z16 x_y in its name
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const data = jest.requireActual("fs").readFileSync(`${__dirname}/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import * as fs from "fs";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import MathUtils from "~/lib/math/MathUtils";
import {RoundStreetTreePicture, StreetTreePicture} from "~/lib/tile-processing/tile3d/utils";
import type {TileRoad} from "~/lib/tile-processing/tile3d/hooks";

/** On roads by right, as the ticket says, or not standing on the ground */
const Allowed = /^(wire|house|shopSign|scooter)/;
const Places: Record<string, string> = {
	'54821_28082': 'test area, Yangmei', '54882_28049': 'Luzhou', '54886_28054': 'betel palms by the Tamsui river',
	'54894_28055': 'bus stops, Taipei', '54735_28238': 'hydrants, Taichung', '54736_28236': 'hydrants, Taichung'
};

function getRoadTest(x: number, y: number, drawn: TileRoad[]): (px: number, pz: number) => number {
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
	// The roads as they are drawn: where houses press on a road whose width is only guessed, it is narrower than the map's
	// usual one (mapmoor#73), and things stand beside what is drawn
	const lines = drawn;

	/** How deep inside a road, metres */
	return (px, pz) => Math.max(0, ...lines.flatMap(({points, half}) => points.slice(1).map(([bx, bz], i) => {
		const [ax, az] = points[i];
		const [dx, dz] = [bx - ax, bz - az];
		const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));

		return (half - Math.hypot(ax + dx * t - px, az + dz * t - pz)) / scale;
	})));
}

let drawn: TileRoad[] = [];
const provider = new Tile3DFromVectorProvider({
	overpassEndpoint: '',
	streetTrees: JSON.parse(fs.readFileSync('src/resources/config.json', 'utf8')).streetTrees,
	heightPromise: async (p): Promise<Float64Array> => new Float64Array(p.length / 2),
	hooks: {packRoads: (all): Float32Array => {
		drawn = all;

		return new Float32Array(0);
	}}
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
	const {instances} = await provider.getCollection({x, y, zoom: 16});
	expect(drawn.length).toBeGreaterThan(0);
	const depth = getRoadTest(x, y, drawn);
	const offenders = instances
		.filter(i => !Allowed.test(i.instanceType) && depth(i.x, i.z) > 0.05)
		.map(i => `${i.instanceType} at ${Math.round(i.x)},${Math.round(i.z)}`);

	expect(instances.length).toBeGreaterThan(0);
	expect(offenders).toEqual([]);
}, 120000);

// #1301
it('has the trees of the street along the roads, and leaves the two behind the houses', async () => {
	const {instances} = await provider.getCollection({x: 54894, y: 28055, zoom: 16});
	const trees = instances.filter(({instanceType}) => instanceType === 'tree');

	expect(trees.length).toBeGreaterThan(100);
	expect(trees.filter(({textureId}) => textureId !== StreetTreePicture && textureId !== RoundStreetTreePicture)).toHaveLength(2);
	expect(trees.filter(({textureId}) => textureId === RoundStreetTreePicture).length).toBeGreaterThan(20);
}, 120000);
