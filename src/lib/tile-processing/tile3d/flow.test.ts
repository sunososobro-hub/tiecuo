import WaterFlow, {FlowLine, getFlowingAreas, WaterOnTile} from "~/lib/tile-processing/tile3d/flow";
import {getRiverTriangles, Point, Shores} from "~/lib/tile-processing/tile3d/shores";

const Size = 611.4962158203125;
const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const line = (id: string, points: Point[], halfWidth: number = 5): FlowLine => ({id, points, halfWidth});
const nothing = async (): Promise<WaterOnTile[]> => [];
const move = ({lines, areas}: WaterOnTile, dx: number, dz: number): WaterOnTile => {
	const to = ([x, z]: Point): Point => [x + dx, z + dz];

	return {lines: lines.map(l => ({...l, points: l.points.map(to)})), areas: areas.map(rings => rings.map(ring => ring.map(to)))};
};

/** The ground falls by `slope` towards larger x; `offset` is where the tile starts */
const falling = (slope: number, offset: number = 0) => async (p: Float64Array): Promise<Float64Array> =>
	Float64Array.from({length: p.length / 2}, (_, i) => 1000 - (p[i * 2] + offset) * slope);

const create = (own: WaterOnTile, slope: number = 0.1, around: () => Promise<WaterOnTile[]> = nothing, offset: number = 0): Promise<WaterFlow> =>
	WaterFlow.create(own, around, falling(slope, offset), Size, 1);

describe('Which way water runs', () => {
	it('runs along the stream, as steeply as the ground', async () => {
		const flow = await create({lines: [line('a', [[100, 300], [500, 300]])], areas: []});
		const [x, z, slope] = flow.getAt(300, 301);

		expect(x).toBeCloseTo(1);
		expect(z).toBeCloseTo(0);
		expect(slope).toBeCloseTo(0.1);
	});

	it('turns with the stream without a jump', async () => {
		const flow = await create({lines: [line('a', [[100, 300], [300, 300], [300, 500]])], areas: []});
		let last = flow.getAt(150, 300);

		for (const [x, z] of [...Array(150).keys()].map((i): Point => [151 + i, 300]).concat([...Array(150).keys()].map((i): Point => [300, 301 + i]))) {
			const here = flow.getAt(x, z);

			expect(Math.hypot(here[0] - last[0], here[1] - last[1])).toBeLessThan(0.35);
			last = here;
		}

		expect(last[1]).toBeCloseTo(1);
	});

	it('turns a waterway round that is drawn uphill, but not for a small bump', async () => {
		const points: Point[] = [[500, 300], [100, 300]];

		expect((await create({lines: [line('a', points)], areas: []})).getAt(300, 300)[0]).toBeCloseTo(1);
		expect((await create({lines: [line('a', points)], areas: []}, 0.01)).getAt(300, 300)[0]).toBeCloseTo(-1);
	});

	it('judges a waterway by all its pieces, those of the tiles around too', async () => {
		const own = {lines: [line('a', [[60, 300], [0, 300]])], areas: <Point[][][]>[]};
		const around = async (): Promise<WaterOnTile[]> => [{lines: [line('a', [[0, 300], [-400, 300]])], areas: []}];

		expect((await create(own)).getAt(30, 300)[0]).toBeCloseTo(-1);
		expect((await create(own, 0.1, around)).getAt(30, 300)[0]).toBeCloseTo(1);
	});

	it('leaves a pond beside a stream still', async () => {
		const flow = await create({lines: [line('a', [[100, 300], [500, 300]])], areas: [[box(250, 330, 300, 380)]]});

		expect(flow.getAt(275, 355)).toEqual([0, 0, 0]);
	});

	it('knows the pieces of one river, and not the pond', () => {
		const areas = [[box(0, 0, 100, 100)], [box(100, 0, 200, 100)], [box(200, 0, 300, 100)], [box(320, 0, 400, 100)]];

		expect(getFlowingAreas(areas, [line('a', [[10, 50], [90, 50]])])).toEqual([true, true, true, false]);
	});

	it('has nothing to say about a tile with ponds only', async () => {
		const around = jest.fn(nothing);

		expect(await create({lines: [], areas: [[box(250, 330, 300, 380)]]}, 0.1, around)).toBeNull();
		expect(around).not.toHaveBeenCalled();
	});

	it('goes on over the edge of a tile, also when the middle line of the river is on the other side', async () => {
		// The river lies across the edge between two tiles; its line is in the first one only
		const first: WaterOnTile = {
			lines: [line('a', [[-10, 560], [200, 580], [Size + 10, 540]])],
			areas: [[box(-9, 480, Size + 9, Size + 9)]]
		};
		const second: WaterOnTile = {lines: [], areas: [[box(-9, -9, Size + 9, 90)]]};
		const a = await create(first, 0.01, async () => [move(second, 0, Size)]);
		const b = await create(second, 0.01, async () => [move(first, 0, -Size)]);

		for (let x = 5; x < Size; x += 50) {
			const [here, there] = [a.getAt(x, Size), b.getAt(x, 0)];

			expect(here[0]).toBeGreaterThan(0.9);
			here.forEach((value, k) => expect(there[k]).toBeCloseTo(value, 4));
		}
	});

	it('fades where a river reaches the sea', async () => {
		const flow = await create({lines: [line('a', [[0, 300], [100, 300]])], areas: [[box(90, -9, Size + 9, Size + 9)]]});

		expect(flow.getAt(110, 300)[0]).toBeGreaterThan(0.9);
		expect(flow.getAt(550, 300)).toEqual([0, 0, 0]);
	});

	it('covers the middle of a river, not of a pond', () => {
		const shores = new Shores([[box(100, 100, 300, 300)]], [], Size, 1);
		const {position} = getRiverTriangles(shores, () => true);

		expect(position.length).toBeGreaterThan(0);
		position.forEach((v, i) => i % 3 !== 1 && expect(v).toBeGreaterThanOrEqual(100));
		expect(getRiverTriangles(shores, () => false).position).toHaveLength(0);
	});
});
