import {describe, expect, it} from "@jest/globals";
import {getCover, getGrowth, getJointDistance, getStraw, getTuft, getWeeds, GroundIndex, groundHash, groundNoise, YardJoints} from "~/app/three/grassLand";
import {FringeFlag} from "~/app/three/projectedRuns";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

const {Asphalt, Farmland0, Grass, ManicuredGrass, Concrete, QuayConcrete, BreakwaterConcrete, RoadPaint, Shore, Water} = ProjectedTextures;
const Places = Array.from({length: 4000}, (_, i): [number, number] => [i % 80 * 1.7 - 40, Math.floor(i / 80) * 2.3 + 900]);
const mean = (f: (x: number, z: number) => number): number => Places.reduce((sum, [x, z]) => sum + f(x, z), 0) / Places.length;
const never = (): boolean => false;

describe('where the blades grow', () => {
	it('has the noise of the ground: the whole numbers of the shader, smooth in between', () => {
		// uvec2(ivec2(p)) * (1597334673, 3812015801), as 32 bit numbers
		const hash = (x: bigint, y: bigint): number => {
			const q = [BigInt.asUintN(32, x * BigInt(1597334673)), BigInt.asUintN(32, y * BigInt(3812015801))];

			return Number(BigInt.asUintN(32, (q[0] ^ q[1]) * BigInt(1597334673)) >> BigInt(8)) / 16777215;
		};

		for (const [x, y] of [[0, 0], [3, 7], [-5, 12], [40000, -40001]]) {
			expect(groundHash(x, y)).toBe(hash(BigInt(x), BigInt(y)));
			expect(groundNoise(x, y)).toBeCloseTo(groundHash(x, y));
		}

		expect(Math.abs(groundNoise(3.999, 7.2) - groundNoise(4.001, 7.2))).toBeLessThan(0.01);
	});

	it('is green in patches, on open land', () => {
		const cover = mean(getCover);

		expect(cover).toBeGreaterThan(0.15);
		expect(cover).toBeLessThan(0.6);
		expect(mean(getStraw)).toBeGreaterThan(0.2);

		const density = mean((x, z) => getGrowth(x, z, -1, 0, never).density);

		// In clumps, but as much of it as the ground is green
		expect(density).toBeGreaterThan(cover * 0.7);
		expect(density).toBeLessThan(cover * 1.1);
	});

	it('leaves roads, water and fields alone, and mows the lawns', () => {
		for (const texture of [Asphalt, Water, Farmland0]) {
			expect(mean((x, z) => getGrowth(x, z, texture, 0, () => true).density)).toBe(0);
		}

		expect(getGrowth(0, 0, ManicuredGrass, 0, never).scale).toBeLessThan(getGrowth(0, 0, Grass, 0, never).scale / 2);
	});

	it('leaves the middle of a quay bare: weeds only in the joints and along walls and roads (#1334)', () => {
		const fine = Array.from({length: 14400}, (_, i): [number, number] => [i % 120 * 0.11 + 300, Math.floor(i / 120) * 0.13 - 70]);
		const average = (texture: number, isAtEdge: () => boolean): number =>
			fine.reduce((sum, [x, z]) => sum + getGrowth(x, z, texture, 1, isAtEdge).density, 0) / fine.length;

		for (const quay of [QuayConcrete, BreakwaterConcrete]) {
			const grown = fine.filter(([x, z]) => getGrowth(x, z, quay, 1, never).density > 0);

			expect(grown.length).toBeGreaterThan(0);
			expect(Math.max(...grown.map(([x, z]) => getJointDistance(x, z)))).toBeLessThan(0.1);
			expect(average(quay, never)).toBeLessThan(average(Concrete, never) / 2);
			expect(average(quay, () => true)).toBeGreaterThan(average(quay, never) * 5);
			expect(average(quay, () => true)).toBeLessThan(average(Concrete, () => true));
		}
	});

	it('is thin beside houses, and stands in tufts and along walls on the concrete', () => {
		const inYard = mean((x, z) => getGrowth(x, z, -1, 1, never).density);
		const alongWalls = mean((x, z) => getGrowth(x, z, -1, 1, () => true).density);

		expect(inYard).toBeGreaterThan(0);
		expect(inYard).toBeLessThan(0.1);
		expect(alongWalls).toBeGreaterThan(inYard * 5);

		for (const [x, z] of Places) {
			if (getGrowth(x, z, Concrete, 1, never).density > 0) {
				expect(getTuft(x, z)).toBeGreaterThan(0);
				expect(getWeeds(x, z)).toBeGreaterThan(0.5);
			}
		}
	});
});

it('draws no lines on the concrete, only a few cracks (partmoor#153)', () => {
	// every joint is missing all along, and no slab differs from the next
	expect(YardJoints).toMatchObject({gaps: 1, shade: 0});
	expect(YardJoints.cracks).toBeGreaterThan(0);
	expect(YardJoints.dark).toBeGreaterThan(0);
});

it('has the weeds of the concrete in tufts, in no line', () => {
	const across = (z: number): number => Array.from({length: 2000}, (_, i) => getTuft(i * 0.11, z)).filter(t => t > 0.5).length / 2000;
	// where the joints used to be, and in the middle of what were slabs: about as many
	const rows = [0, 3.6, 7.2, 1.8, 5.4, 9].map(across);

	for (const share of rows) {
		expect(share).toBeGreaterThan(0.01);
		expect(share).toBeLessThan(0.3);
	}
});

describe('what the map has at a place', () => {
	const square = (size: number, id: number, across: number[]): {position: number[]; uv: number[]; ids: number[]} => {
		const corners = [[0, 0], [size, 0], [size, size], [0, 0], [size, size], [0, size]];

		return {position: corners.flatMap(([x, z]) => [x, 0, z]), uv: corners.flatMap(([x]) => [x === 0 ? across[0] : across[1], 0]), ids: corners.map(() => id)};
	};
	const build = (...squares: ReturnType<typeof square>[]): GroundIndex => {
		const work = GroundIndex.build(squares.map(({position, uv, ids}) => ({
			position: new Float32Array(position), uv: new Float32Array(uv), normalId: new Uint8Array(ids.flatMap(id => [0, 0, 0, id]))
		})));

		for (;;) {
			const {done, value} = work.next();

			if (done) {
				return value as GroundIndex;
			}
		}
	};

	it('is what was laid last, but not the paint', () => {
		const ground = build(square(30, Grass, [0, 1]), square(12, Asphalt, [0, 1]), square(6, RoadPaint, [0, 1]));

		expect(ground.getTexture(20, 20, 0, 0)).toBe(Grass);
		expect(ground.getTexture(3, 3, 0, 0)).toBe(Asphalt);
		expect(ground.getTexture(31, 3, 0, 0)).toBe(-1);
	});

	it('stops at the bank and at a ragged edge', () => {
		const water = build(square(20, Shore, [-5, 15]));
		const edge = build(square(20, Grass + FringeFlag, [0, 1]));

		expect(water.getTexture(2, 8, 0, 0)).toBe(-1);
		expect(water.getTexture(12, 8, 0, 0)).toBe(Shore);
		// Its middle is always there, its outer line never
		expect(edge.getTexture(10, 8, 3, 4)).toBe(Grass);
		expect(edge.getTexture(0.01, 8, 3, 4)).toBe(-1);
	});
});
