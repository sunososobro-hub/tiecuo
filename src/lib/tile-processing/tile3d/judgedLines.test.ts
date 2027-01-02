import judgeTile, {isDitch} from "./judgedLines";
import {DitchFlag, ShoreNumbers} from "./shoreNumbers";
import getMapmoor from "~/lib/mapmoor";
import {chooseGround, setGroundChoices} from "./groundMaterials";
import {PavementSize, ProjectedTextures} from "./textures";
import Tile3DProjectedGeometry, {ZIndexMap} from "./features/Tile3DProjectedGeometry";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import VectorNode from "~/lib/tile-processing/vector/features/VectorNode";
import {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";
import {VectorPolylineDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

/** The top of the wall of a ditch on either side. Meters, as in mapmoor */
const DitchWall = 0.3;
const nodes = (points: [number, number][]): VectorNode[] =>
	points.map(([x, y]) => ({type: 'node', x, y, rotation: 0, osmReference: null, descriptor: null}));
const line = (id: number, descriptor: VectorPolylineDescriptor, points: [number, number][]): VectorFeatureCollection['polylines'][number] =>
	({type: 'polyline', osmReference: {type: OSMReferenceType.Way, id}, descriptor, nodes: nodes(points)});
const house = (id: number, x: number, z: number): VectorFeatureCollection['areas'][number] => ({
	type: 'area', osmReference: {type: OSMReferenceType.Way, id}, descriptor: {type: 'building'},
	rings: [{type: VectorAreaRingType.Outer, nodes: nodes([[x, z], [x + 9, z], [x + 9, z + 9], [x, z + 9], [x, z]])}]
});
const stream: VectorPolylineDescriptor = {type: 'waterway', waterwayType: 'stream', width: 2};
/** Along z from the open land into a village */
const village = (from: number): VectorFeatureCollection['areas'] =>
	Array.from({length: 14}, (_, i) => [house(i * 2 + 10, 306, from + i * 14), house(i * 2 + 11, 285, from + i * 14)]).flat();
const world = (polylines: VectorFeatureCollection['polylines'], areas: VectorFeatureCollection['areas'] = []): VectorFeatureCollection => ({nodes: [], polylines, areas});
const judgeLines = async (...args: Parameters<typeof judgeTile>): Promise<VectorFeatureCollection['polylines']> => (await judgeTile(...args)).polylines;
const empty = {getFeaturesOfTypes: (): Promise<VectorFeatureCollection> => Promise.resolve(world([]))};
const layDitches = (lines: VectorFeatureCollection['polylines'], scale: number = 1): Tile3DProjectedGeometry[] =>
	<Tile3DProjectedGeometry[]><unknown>getMapmoor().createDitches({lines, scale, materialNumbers: ShoreNumbers}).getFeatures();
const isDitchGround = (ground: Pick<Tile3DProjectedGeometry, 'textureIdBuffer' | 'uvBuffer'>): boolean =>
	getMapmoor().isDitchGround({ground, materialNumbers: ShoreNumbers});

afterEach(() => setGroundChoices());

it('cuts a stream where it comes into a village and lays a narrow ditch from there on', async () => {
	const lines = await judgeLines(world([line(1, stream, [[300, 100], [300, 500]])], village(300)), empty, 100, 28000, 16, () => {});

	expect(lines.map(isDitch)).toEqual([false, true]);

	const [ditch] = layDitches(lines.filter(isDitch), 1.1);
	const xs = ditch.positionBuffer.filter((_, i) => i % 3 === 0);
	const [u, v] = [0, 1].map(k => [...ditch.uvBuffer].filter((_, i) => i % 2 === k));

	expect(ditch.zIndex).toBe(ZIndexMap.Waterway);
	expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo((1.2 + DitchWall * 2) * 1.1, 3);
	// from the top of the wall to the middle of the water, on both sides
	expect(Math.min(...u)).toBeCloseTo(-DitchWall, 3);
	expect(Math.max(...u)).toBeCloseTo(0.6, 3);
	expect(v.every(value => value === DitchFlag)).toBe(true);
	expect(isDitchGround(ditch)).toBe(true);
	expect(isDitchGround({textureIdBuffer: ditch.textureIdBuffer, uvBuffer: new Float32Array([1, 1])})).toBe(false);
	xs.forEach((x, i) => expect(u[i]).toBeCloseTo(0.6 - Math.abs(x - 300) / 1.1, 3));
});

describe('drains no house tells (mapmoor#171)', () => {
	const drain: VectorPolylineDescriptor = {type: 'waterway', waterwayType: 'drain', width: 1};
	const main: VectorPolylineDescriptor = {type: 'path', pathType: 'roadway', roadClass: 'primary', width: 10};
	const along: [number, number][] = [[300, 100], [300, 500]];
	const beside = line(2, main, [[316, 0], [316, 600]]);
	const judge = async (line: VectorFeatureCollection['polylines'][number], road: typeof beside[], getHeight: (x: number, z: number) => number): Promise<boolean> =>
		isDitch((await judgeLines(world([line, ...road]), empty, 100, 28000, 16, () => {}, async positions =>
			Float64Array.from({length: positions.length / 2}, (_, i) => getHeight(positions[i * 2], positions[i * 2 + 1]))))[0]);
	const flat = (): number => 7;

	it('is a ditch along a main road on flat land, and a stream in the hills', async () => {
		expect(await judge(line(1, stream, along), [beside], flat)).toBe(true);
		expect(await judge(line(1, stream, along), [beside], (_, z) => z * 0.3)).toBe(false);
		expect(await judge(line(1, stream, along), [], flat)).toBe(false);
	});

	it('takes what the map calls a drain for one of concrete beside a road, and of earth in the fields', async () => {
		expect(await judge(line(1, drain, along), [beside], flat)).toBe(true);
		expect(await judge(line(1, drain, along), [], flat)).toBe(false);
	});
});

it('keeps both walls along a ditch with bends', () => {
	const bends: [number, number][] = [[300, 100], [306, 118], [301, 131], [318, 140], [320, 170]];
	const [{positionBuffer: p, uvBuffer: uv}] = layDitches([line(1, {...stream, width: 1.2}, bends)]);
	// what the ground shows at a place, as the graphics card finds it
	const read = (x: number, z: number): number => {
		for (let i = 0; i < p.length; i += 9) {
			const [ax, az, bx, bz, cx, cz] = [p[i], p[i + 2], p[i + 3], p[i + 5], p[i + 6], p[i + 8]];
			const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
			const b = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area, c = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;

			if (b >= -1e-3 && c >= -1e-3 && b + c <= 1.001) {
				const k = i / 3 * 2;

				return uv[k] * (1 - b - c) + uv[k + 2] * b + uv[k + 4] * c;
			}
		}

		return NaN;
	};

	for (let i = 1; i < bends.length; i++) {
		const [[ax, az], [bx, bz]] = [bends[i - 1], bends[i]];
		const length = Math.hypot(bx - ax, bz - az);

		for (const t of [0.2, 0.5, 0.8]) {
			for (const [off, expected] of [[0, 0.6], [0.8, -0.2], [-0.8, -0.2], [0.4, 0.2], [-0.4, 0.2]]) {
				const u = read(ax + (bx - ax) * t - (bz - az) / length * off, az + (bz - az) * t + (bx - ax) / length * off);

				expect(Math.abs(u - expected)).toBeLessThan(0.08);
			}
		}
	}
});

it('asks the tile next door, once, and goes on without it when it cannot be had', async () => {
	const asked: string[] = [];
	const provider = {
		getFeaturesOfTypes: (x: number, y: number): Promise<VectorFeatureCollection> => {
			asked.push(`${x}/${y}`);

			return x === 201 ? Promise.resolve(world([], village(5))) : Promise.reject(new Error('gone'));
		}
	};
	const tile = (): VectorFeatureCollection => world([line(1, stream, [[300, 500], [300, 611]])]);
	const last = async (): Promise<boolean> => isDitch((await judgeLines(tile(), provider, 200, 28000, 16, () => {})).slice(-1)[0]);

	// all its houses are over there
	expect(await last()).toBe(true);
	expect(await last()).toBe(true);
	expect(asked).toEqual(['201/28000']);
	expect(isDitch((await judgeLines(tile(), provider, 300, 28000, 16, () => {}))[0])).toBe(false);
});

it('lays bare earth where a path is a trail, unless the list or a tag says otherwise', () => {
	const way = {type: OSMReferenceType.Way, id: 5};
	const choose = (more: object): number => chooseGround(way, {kind: 'footway', judged: 'soil', ...more}, 1).chosen?.textureId;

	expect(choose({})).toBe(ProjectedTextures.Soil);
	expect(choose({judged: undefined})).toBeUndefined();
	expect(chooseGround(way, {kind: 'footway', surface: 'paving_stones', judged: 'soil'}, 1).chosen).toEqual({textureId: ProjectedTextures.Pavement, uvScale: PavementSize});
	setGroundChoices({'way/5': 'sand'});
	expect(choose({})).toBe(ProjectedTextures.Sand);
});

describe('a harbour and the sea (mapmoor#78)', () => {
	const area = (id: number, descriptor: VectorFeatureCollection['areas'][number]['descriptor'], x0: number, z0: number, x1: number, z1: number): VectorFeatureCollection['areas'][number] => ({
		type: 'area', osmReference: {type: OSMReferenceType.Way, id}, descriptor,
		rings: [{type: VectorAreaRingType.Outer, nodes: nodes([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]])}]
	});
	// A mole from z 300 to 325, the basin on one side and the sea on the other
	const harbour = [
		area(1, {type: 'water'}, 50, 100, 400, 300), area(2, {type: 'water'}, 50, 325, 400, 600), area(3, {type: 'harbour', harbourKind: 'basin'}, 50, 100, 400, 300)
	];
	const service: VectorPolylineDescriptor = {type: 'path', pathType: 'roadway', roadClass: 'service', pathMaterial: 'asphalt', width: 6};
	const judge = (): ReturnType<typeof judgeTile> =>
		judgeTile(world([line(407487523, service, [[80, 312], [380, 312]])], harbour), empty, 400, 28000, 16, () => {});

	it('makes the road on a mole and the ground beside it one quay', async () => {
		const {polylines, quays} = await judge();

		expect(polylines.map(({descriptor}) => descriptor.judged?.partOf)).toEqual(['quay']);
		// from the edge of the basin to the sea
		expect(quays.some(({rings: [{nodes: ring}]}) => [[200, 300], [200, 325]].every(([x, z]) =>
			ring.slice(1).some((b, i) => Math.abs(b.y - z) < 0.1 && Math.abs(ring[i].y - z) < 0.1 && Math.min(b.x, ring[i].x) < x && Math.max(b.x, ring[i].x) > x)))).toBe(true);
		expect(quays[0].descriptor).toMatchObject({type: 'harbour', harbourKind: 'land'});
	});

	it('leaves a road alone that config.json gives a ground of its own', async () => {
		setGroundChoices({'way/407487523': 'asphalt'});
		expect((await judge()).polylines[0].descriptor.judged).toBeUndefined();
	});

	it('lays shingle by the water only where the game says it is the shore', async () => {
		const map = world([line(1, {...service, surface: 'asphalt'}, [[440, 100], [440, 500]])], [area(1, {type: 'water'}, 50, 0, 400, 611)]);
		const {getShingle} = await judgeTile(map, empty, 500, 28000, 16, () => {});

		expect(getShingle(map, () => false)).toEqual([]);

		const laid = getShingle(map, () => true);

		expect(laid.length).toBeGreaterThan(0);
		expect(laid.every(({descriptor}) => descriptor.type === 'ground' && descriptor.material === 'gravel')).toBe(true);
	});
});
