import {fillFineRing, fillWalls, FineRings, RingCells, RingCorners} from "~/app/three/ringGrid";
import getMapmoor from "~/lib/mapmoor";
import type {Coast, CoastSource} from "../../../mapmoor/earthworks";
import {CellSize, LevelSquares, TileCells} from "~/lib/earthworks/grid";

// The rings of the ground on what the map code changes about the land

const {createEarthworks, createEarthworksMap, getRoadStrips} = getMapmoor();
// The game makes its coast from a tile (`createTileCoast`); here one is laid out by hand
const {createCoast} = getMapmoor() as unknown as {createCoast(source: CoastSource): Coast};

type Height = (x: number, z: number) => number;

const Size = CellSize * TileCells;

test('the fine rings go over into each other and into the land', () => {
	const hillside: Height = (x, z) => x * 0.6 + z * 0.05;
	const works = createEarthworks({strips: getRoadStrips([{points: [[300, 0], [330, 200], [290, 611]], halfWidth: 3}], Size, hillside), getNatural: hillside});
	const map = createEarthworksMap();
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

test('land known finely is shaded as steep as it is, other land as its large triangles (#1194)', () => {
	// a bank of 4 m in level land
	const bank: Height = x => x > 100 ? 4 : x > 96 ? x - 96 : 0;
	const map = createEarthworksMap();

	map.add(createEarthworks({strips: [], getNatural: () => 0, getDetail: bank}).getBuffers(), 0, 0);

	const [round, real] = [false, true].map(isDetailed => {
		const ring = new Float32Array(RingCorners ** 2 * 4);

		fillFineRing(ring, 0, 0, 0, 0, () => 0, (x, z) => map.getBlock(x, z), isDetailed);

		return Array.from({length: RingCells}, (_, x) => ring[(40 * RingCorners + x) * 4 + 2]);
	});

	expect(Math.max(...round)).toBeLessThan(0.05);
	expect(Math.max(...real)).toBeGreaterThan(0.6);
});

test('the drawn ground stays below the water, also where a ring takes the shape of the next one', () => {
	// The sea in the south, a basin cut 120 m into the land, and a survey that knows of neither
	const hill = (x: number): number => Math.max(0, x - 180) * 0.025 * 1.1;
	const coast = createCoast({
		water: [[[-Size, -Size], [250, -Size], [250, 200], [370, 200], [370, 330], [250, 330], [250, 2 * Size], [-Size, 2 * Size]]],
		basins: [[[190, 200], [370, 200], [370, 330], [190, 330]]], ports: [], decks: [], getNatural: hill, scale: 1.1
	});
	const works = createEarthworksMap();

	works.add(createEarthworks({strips: [], getNatural: hill, coast}).getBuffers(), 0, 0);

	for (const level of [0, 1]) {
		const [originX, originZ] = [300, 300].map(v => Math.round(v / CellSize * LevelSquares[level]) - 64 >> 1 << 1);
		const [shape, walls] = [new Float32Array(RingCorners ** 2 * 4), new Float32Array(RingCorners ** 2 * 4)];

		fillFineRing(shape, 0, level, originX, originZ, (x, z) => hill(x * CellSize), (x, z) => works.getBlock(x, z));
		expect(fillWalls(walls, 0, level, originX, originZ, (x, z) => works.getWall(x, z))).toBe(true);

		for (let i = 0; i < RingCorners ** 2; i++) {
			const x = (originX + i % RingCorners) * CellSize / LevelSquares[level];
			const z = (originZ + Math.floor(i / RingCorners)) * CellSize / LevelSquares[level];

			// In the basin, further from its edge than one square of the next ring
			if (x > 255 && x < 355 && z > 215 && z < 315) {
				expect(shape[i * 4] + walls[i * 4 + 2]).toBeLessThan(0);
				expect(shape[i * 4 + 1] + walls[i * 4 + 3]).toBeLessThan(0);
			}
		}
	}
});
