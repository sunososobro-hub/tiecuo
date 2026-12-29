import Earthworks, {Reach, Strip} from "./Earthworks";
import createBumps, {CalmLand} from "./bumps";
import EarthworksMap, {getFirstCell} from "./EarthworksMap";
import {CellSize, TileCells} from "./grid";
import LandHeights from "./landHeights";
import getRoadStrips, {RoadLine} from "./roadStrips";
import {fillFineRing, FineRings, RingCells, RingCorners} from "~/app/three/ringGrid";
import {Corner, CutGeometry, cutInCell, isCellChanged, useEarthworks} from "~/lib/tile-processing/tile3d/builders/earthworksCutter";

type Height = (x: number, z: number) => number;

const TileSize = CellSize * TileCells;
/** The land is flat between its corners, so a slope that is even stays even */
const hillside: Height = (x, z) => x * 0.6 + z * 0.05;
const build = (roads: RoadLine[], land: Height): Earthworks => new Earthworks(getRoadStrips(roads, TileSize, land), land);
const getGround = (works: Earthworks, land: Height): Height => (x, z) => land(x, z) + works.getChange(x, z);

test('nothing changes where the land is flat', () => {
	const land: Height = (x, z) => 150 + x * 0.02 + z * 0.02;

	expect(build([{points: [[100, 0], [130, 300], [90, 611]], halfWidth: 4}], land).isEmpty).toBe(true);
});

test('a road along a slope is level from side to side, the hill beside it stays', () => {
	const road: RoadLine = {points: [[300, 0], [300, 611]], halfWidth: 3};
	const works = build([road], hillside);
	const ground = getGround(works, hillside);

	for (let z = 20; z < 590; z += 3.7) {
		expect(Math.abs(ground(303, z) - ground(297, z))).toBeLessThan(0.02);
		expect(Math.abs(ground(300, z) - hillside(300, z))).toBeLessThan(0.05);
		// cut into the hill above it, filled up below it
		expect(ground(308, z)).toBeLessThan(hillside(308, z));
		expect(ground(292, z)).toBeGreaterThan(hillside(292, z));

		for (const side of [-1, 1]) {
			const x = 300 + side * (road.halfWidth + Reach + 3);
			expect(ground(x, z)).toBe(hillside(x, z));
		}
	}
});

test('two hundred meters of winding road can be walked: no steps, no holes', () => {
	const land: Height = (x, z) => x * 0.6 + 15 * Math.sin(z / 60);
	const points: [number, number][] = Array.from({length: 40}, (_, i) => [300 + 25 * Math.sin(i / 3), 60 + i * 12]);
	const ground = getGround(build([{points, halfWidth: 3}], land), land);
	let [length, last] = [0, null as number];

	for (let i = 1; i < points.length; i++) {
		const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];

		for (let t = 0; t < 1; t += 0.05) {
			const height = ground(ax + (bx - ax) * t, az + (bz - az) * t);

			expect(Math.abs(height - (last ?? height))).toBeLessThan(0.4);
			last = height;
		}

		length += Math.hypot(bx - ax, bz - az);
	}

	expect(length).toBeGreaterThan(200);
});

test('heights that are missing beyond the tile are no cliff', async () => {
	const land = await LandHeights.load(async positions => Float64Array.from({length: positions.length / 2}, (_, i) => {
		const [x, z] = [positions[i * 2], positions[i * 2 + 1]];

		return x < -1 ? 0 : 800 + z * 0.1;
	}));

	expect(land.getAt(300, 200)).toBeCloseTo(820, 5);
	expect(land.getAt(-50, 200)).toBeCloseTo(820, 5);
});

test('the two legs of a hairpin keep their own heights', () => {
	// 16 m apart on the map, 10 m in height
	const legs: RoadLine = {points: [[300, 60], [300, 400], [308, 412], [316, 400], [316, 60]], halfWidth: 2.5};
	const ground = getGround(build([legs], hillside), hillside);

	for (let z = 100; z < 340; z += 5) {
		for (const x of [300, 316]) {
			expect(Math.abs(ground(x + 2.5, z) - ground(x - 2.5, z))).toBeLessThan(0.15);
			expect(Math.abs(ground(x, z) - hillside(x, z))).toBeLessThan(0.5);
		}
	}
});

test('roads that meet do so at one height', () => {
	const works = build([
		{points: [[300, 40], [300, 300], [300, 560]], halfWidth: 3}, {points: [[300, 300], [420, 330]], halfWidth: 2.5}
	], hillside);
	const ground = getGround(works, hillside);

	expect(Math.abs(ground(301, 300) - ground(299, 300))).toBeLessThan(0.25);
	// 3 m up the side road, on land that rises 1.8 m there
	expect(Math.abs(ground(303, 300.7) - ground(300, 300))).toBeLessThan(1.2);
});

test('a road goes on in the next tile at the same height', () => {
	// The second tile is east of the first, both know 57 m of the other
	const land: Height = (x, z) => x * 0.5 + 6 * Math.sin(z / 40) + 4 * Math.sin(x / 25);
	const points: [number, number][] = Array.from({length: 80}, (_, i) => [300 + 40 * Math.sin(i / 5), i * 16]);
	const map = new EarthworksMap();
	const tiles = [0, 1].map(tile => {
		const known = points.map(([x, z]): [number, number] => [x, z - tile * TileSize]).filter(([, z]) => z > -70 && z < TileSize + 70);
		const works = build([{points: known, halfWidth: 3}], (x, z) => land(x, z + tile * TileSize));

		map.add(works.getBuffers(), ...getFirstCell(100 + tile, 200));

		return works;
	});

	for (let x = 240; x < 360; x += 2.5) {
		expect(Math.abs(tiles[0].getChange(x, TileSize) - tiles[1].getChange(x, 0))).toBeLessThan(0.12);
	}

	const [cellX, cellZ] = getFirstCell(100, 200);
	const at = (x: number, z: number): number => map.getChange(cellX * CellSize + x, cellZ * CellSize + z);

	expect(at(300, 200)).toBeCloseTo(tiles[0].getChange(300, 200), 3);
	expect(at(310, TileSize + 200)).toBeCloseTo(tiles[1].getChange(310, 200), 3);

	map.remove(tiles[0].getBuffers(), cellX, cellZ);
	map.remove(tiles[1].getBuffers(), cellX, cellZ + TileCells);
	expect(map.isEmpty).toBe(true);
});

test('a strip can be anything that lies at a height of its own, the bed of a stream too', () => {
	const bed: Strip = {points: [0, 200, 400, 611].map(z => ({x: 300, z, height: 97, share: 1})), halfWidth: 4};
	const works = new Earthworks([bed], () => 100);

	expect(works.getChange(300, 300)).toBeCloseTo(-3, 2);
	expect(works.getChange(300 + 4 + Reach + CellSize / 16, 300)).toBeCloseTo(0, 5);
	expect(works.getShareAt(303, 300)).toBeCloseTo(1, 2);
});

test('what lies on the ground is cut without losing any of it, plants end where the ground is made', () => {
	const works = build([{points: [[300, 0], [300, 611]], halfWidth: 3}], hillside);
	const [cellX, cellZ] = [Math.floor(300 / CellSize), 5];
	const [x, z] = [cellX * CellSize, cellZ * CellSize];
	const triangle: Corner[] = [[x + 1, z + 2, 0, 0], [x + 7, z + CellSize - 1, 0, 1], [x + CellSize - 2, z + 5, 1, 0]];
	const getArea = ({position}: CutGeometry): number => {
		let area = 0;

		for (let i = 0; i < position.length; i += 9) {
			const [ax, , az, bx, , bz, cx, , cz] = position.slice(i, i + 9);
			const part = ((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) / 2;

			// all of them look up
			expect(part).toBeGreaterThan(0);
			area += part;
		}

		return area;
	};
	const cut = (isSoft: boolean): CutGeometry => useEarthworks(works, () => {
		const out: CutGeometry = {position: [], uv: [], share: []};

		expect(isCellChanged(cellX, cellZ)).toBe(true);
		cutInCell(triangle, cellX, cellZ, isSoft, out);

		return out;
	});
	const whole = getArea({position: triangle.flatMap(([px, pz]) => [px, 0, pz]), uv: [], share: []});

	expect(getArea(cut(false))).toBeCloseTo(whole, 0);
	expect(cut(false).share.every(share => share === 0)).toBe(true);
	expect(getArea(cut(true))).toBeLessThan(whole * 0.9);
	expect(isCellChanged(cellX, cellZ)).toBe(false);
});

test('the fine rings go over into each other and into the land', () => {
	const works = build([{points: [[300, 0], [330, 200], [290, 611]], halfWidth: 3}], hillside);
	const map = new EarthworksMap();
	// A tile whose first cell is 0, 0
	const landAt: Height = (x, z) => hillside(x * CellSize, z * CellSize);

	map.add(works.getBuffers(), 0, 0);

	const rings = [0, 1, 2].map(level => {
		const ring = new Float32Array(RingCorners ** 2 * 4);
		const middle = [128, 64, 32][level];

		fillFineRing(ring, 0, level, middle - 64, middle - 64, landAt, (x, z) => map.getBlock(x, z));

		return ring;
	});
	const at = (level: number, x: number, z: number, part: number): number => rings[level][(z * RingCorners + x) * 4 + part];

	expect(FineRings).toBe(3);

	for (let z = 0; z <= RingCells; z += 2) {
		for (let x = 0; x <= RingCells; x += 2) {
			// ring 1 and 2 start 64 and 96 of their own squares before these
			expect(at(0, x, z, 1)).toBeCloseTo(at(1, 32 + x / 2, 32 + z / 2, 0), 3);
			expect(at(1, x, z, 1)).toBeCloseTo(at(2, 32 + x / 2, 32 + z / 2, 0), 3);
			expect(at(2, x, z, 1)).toBeCloseTo(landAt((32 - 64 + x) / 4, (32 - 64 + z) / 4), 3);
		}
	}
});

describe('humps on the bank beside a road (#297)', () => {
	const road: RoadLine = {points: [[300, -50], [300, 660]], halfWidth: 3};
	const buildUneven = (land: Height, calm: Partial<CalmLand> = {}, origin: number = 0): Earthworks => new Earthworks(
		getRoadStrips([road], TileSize, land), land, createBumps(2.8e6, 1.35e7 + origin, {areas: [], lines: [], ...calm})
	);
	const plain = build([road], hillside);

	test('the bank has them, the road and the hill behind do not', () => {
		const works = buildUneven(hillside);
		const added: number[] = [];

		for (let z = 5; z < 600; z += 2.3) {
			for (const x of [-Reach - 6, -3, -1, 0, 2, 3, Reach + 6]) {
				expect(works.getChange(300 + x, z)).toBeCloseTo(plain.getChange(300 + x, z), 5);
			}

			added.push(works.getChange(311, z) - plain.getChange(311, z));
		}

		expect(Math.max(...added)).toBeGreaterThan(0.25);
		expect(Math.min(...added)).toBeLessThan(-0.25);
		expect(Math.max(...added.map(Math.abs))).toBeLessThan(0.85);
	});

	test('level land has none', () => {
		expect(buildUneven((x, z) => 150 + x * 0.02 + z * 0.02).isEmpty).toBe(true);
	});

	test('houses and streams stay where they are', () => {
		const works = buildUneven(hillside, {
			areas: [[[[306, 100], [318, 100], [318, 130], [306, 130]]]], lines: [{points: [[320, 200], [280, 200]], halfWidth: 1}]
		});

		for (let x = 306; x <= 318; x += 1.5) {
			for (const z of [100, 107, 115, 130, 200]) {
				expect(works.getChange(x, z)).toBeCloseTo(plain.getChange(x, z), 1);
			}
		}
	});

	test('two tiles agree on them', () => {
		const [west, east] = [0, TileSize].map(origin => buildUneven(hillside, {}, origin));
		const flat = (x: number): number => east.getChange(x, 0) - west.getChange(x, TileSize);

		for (let x = 280; x < 320; x += 1.1) {
			// the hill itself is not the same in both
			expect(Math.abs(flat(x) - (plain.getChange(x, 0) - plain.getChange(x, TileSize)))).toBeLessThan(0.02);
		}
	});
});
