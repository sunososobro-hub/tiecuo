// The garden walls of the map are open where a road or path goes through (mapmoor#156): real tiles through the same code as in the game.
// What is checked is what hides the view (`readGardenWalls`), so the camera and the eye find the gate open as well. Tiles: our own map,
// © OpenStreetMap contributors (ODbL), buildings also from Overture (CC BY 4.0)
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const {existsSync, readFileSync} = jest.requireActual("fs");
		const folder = [__dirname, `${__dirname}/../../../lib/tile-processing/tile3d/roadScan`].find(f => existsSync(`${f}/${x}_${y}.pbf`));

		if (!folder) {
			throw new Error('not one of the tiles kept here');
		}

		const data = readFileSync(`${folder}/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {getCrossed, readGardenWalls, type SightWall} from "~/app/controls/gardenWalls";
import type {TileRoad} from "~/lib/tile-processing/tile3d/hooks";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

const Size = 611.4962158203125;
/** At least so much of the walls is left, both faces together, in map units */
const Places: Record<string, [string, number]> = {
	'54881_28530': ['the power station of Green Island, way/430607406', 400], '54882_28049': ['a substation in Luzhou, way/136854902', 100]
};

let roads: TileRoad[] = [];
const provider = new Tile3DFromVectorProvider({
	overpassEndpoint: '',
	heightPromise: async (p): Promise<Float64Array> => new Float64Array(p.length / 2),
	hooks: {packRoads: (all): Float32Array => {
		roads = all;

		return new Float32Array(0);
	}}
});

async function getWalls(tile: string): Promise<SightWall[]> {
	const [x, y] = tile.split('_').map(Number);
	const {hugging} = await provider.getCollection({x, y, zoom: 16});

	// The hedges on the middle of divided roads are none of these
	return hugging.filter(({textureIdBuffer}) => textureIdBuffer[0] !== ProjectedTextures.Hedge).flatMap(piece => {
		const walls = readGardenWalls(piece);

		return Array.from({length: walls.length / 5}, (_, i): SightWall => {
			const [ax, az, bx, bz, top] = walls.slice(i * 5, i * 5 + 5);

			return {ax, az, bx, bz, bottom: 0, top};
		});
	});
}

/** Along the middle of every road. A wall that runs beside one may still stand on its edge: many widths are only guessed */
const getBlocked = (walls: SightWall[]): string[] => roads.flatMap(({points, roadClass}) => points.slice(1).flatMap(([bx, bz], i) => {
	const [ax, az] = points[i];

	return getCrossed(walls, {x: ax, z: az}, {x: bx, z: bz}).length > 0 ? [`${roadClass} at ${Math.round(ax)},${Math.round(az)}`] : [];
}));

beforeAll(() => {
	(<const>['log', 'warn', 'error']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

it.each(Object.entries(Places))('no wall stands across a road: %s %s', async (tile, [, least]) => {
	const walls = await getWalls(tile);
	const length = walls.reduce((sum, {ax, az, bx, bz}) => sum + Math.hypot(bx - ax, bz - az), 0);

	expect(roads.some(({points}) => points.some(([x, z]) => x > 0 && z > 0 && x < Size && z < Size))).toBe(true);
	expect(length).toBeGreaterThan(least);
	expect(getBlocked(walls)).toEqual([]);
}, 120000);
