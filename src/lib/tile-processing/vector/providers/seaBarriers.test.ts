import * as fs from 'fs';
import PBFVectorFeatureProvider from "~/lib/tile-processing/vector/providers/PBFVectorFeatureProvider";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";

jest.mock('~/lib/tile-processing/vector/providers/fetchVectorTile', () => ({__esModule: true, default: jest.fn()}));
// the build reads it as a default import, the tests' compiler does not
jest.mock('pbf', () => ({__esModule: true, default: jest.requireActual('pbf')}));

const Pbf = jest.requireActual('pbf');
const proto = require('./pbf/vector_tile.js').Tile;

const LineType = 2;
const PolygonType = 3;
const zigzag = (n: number): number => (n << 1) ^ (n >> 31);

/** Commands of one line or, closed, of one ring, in tile units */
function commands(points: [number, number][], isClosed: boolean): number[] {
	const steps = points.map(([x, y], i) => [x - (points[i - 1]?.[0] ?? 0), y - (points[i - 1]?.[1] ?? 0)]);
	const params = steps.map(step => step.map(zigzag));

	return [9, ...params[0], (params.length - 1) << 3 | 2, ...params.slice(1).flat(), ...(isClosed ? [15] : [])];
}

function layer(name: string, features: {tags: Record<string, string | number>; type: number; geometry: number[]}[]): unknown {
	const keys: string[] = [];
	const values: Record<string, string | number>[] = [];

	return {
		version: 2,
		name,
		extent: 4096,
		keys,
		values,
		features: features.map(({tags, type, geometry}) => ({
			type,
			geometry,
			tags: Object.entries(tags).flatMap(([key, value]) => {
				if (!keys.includes(key)) {
					keys.push(key);
				}

				values.push(typeof value === 'string' ? {string_value: value} : {double_value: value});

				return [keys.indexOf(key), values.length - 1];
			})
		}))
	};
}

const line = (tags: Record<string, string | number>): {tags: typeof tags; type: number; geometry: number[]} =>
	({tags, type: LineType, geometry: commands([[100, 100], [900, 100]], false)});
const square = (tags: Record<string, string | number>): {tags: typeof tags; type: number; geometry: number[]} =>
	({tags, type: PolygonType, geometry: commands([[100, 100], [500, 100], [500, 500], [100, 500]], true)});

function serve(...layers: unknown[]): void {
	const pbf = new Pbf();

	proto.write({layers}, pbf);
	(fetchVectorTile as jest.Mock).mockResolvedValue(pbf.finish());
}

const read = (): ReturnType<PBFVectorFeatureProvider['getCollection']> => new PBFVectorFeatureProvider().getCollection({x: 0, y: 0, zoom: 16});

test('sea barriers are read with their kind and tags, apart from the lines and areas of the ground', async () => {
	serve(
		layer('harbour', [square({type: 'harbourLand', harbourType: 'breakwater'})]),
		layer('seaBarrier', [
			line({type: 'seaBreakwater', width: 8, material: 'concrete', surface: 'rock'}),
			line({type: 'seaGroyne'}),
			square({type: 'seaGroyne'}),
			line({type: 'seaWall'})
		])
	);

	const {seaBarriers, areas, polylines} = await read();

	expect(seaBarriers.map(({type, descriptor}) => [type, descriptor.barrierKind])).toEqual([
		['polyline', 'breakwater'], ['polyline', 'groyne'], ['area', 'groyne'], ['polyline', 'seawall']
	]);
	expect(seaBarriers[0].descriptor).toMatchObject({type: 'seaBarrier', width: 8, material: 'concrete', surface: 'rock'});
	expect(polylines).toEqual([]);
	// what the harbour had before is still all there, and nothing is added to it
	expect(areas.map(({descriptor}) => [descriptor.type, descriptor.harbourType])).toEqual([['harbour', 'breakwater']]);
});

test('a tile without sea barriers reads as before', async () => {
	serve(layer('harbour', [square({type: 'harbourLand'})]));

	expect(await read()).not.toHaveProperty('seaBarriers');
});

test('the decoder reads every tag the sea barrier layer carries', () => {
	const profile = fs.readFileSync('tools/map/profile.py', 'utf8');
	const start = profile.indexOf('private static void processSeaBarrier');
	const written = Array.from(profile.slice(start, profile.indexOf('public void processFeature', start)).matchAll(/setAttr\("(\w+)"/g), match => match[1]);
	const provider = fs.readFileSync('src/lib/tile-processing/vector/providers/PBFVectorFeatureProvider.ts', 'utf8');

	expect(written).toEqual(['type', 'width', 'surface', 'material']);
	expect(written.filter(key => !new RegExp(`^\\t${key}: TagTypes\\.`, 'm').test(provider))).toEqual([]);
});
