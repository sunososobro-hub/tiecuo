jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
jest.mock('three/tsl', () => ({
	uniform: (value: unknown): unknown => ({value, setGroup(): unknown { return this; }}), texture: (value: unknown): unknown => ({value})
}), {virtual: true});

import SnowCover, {getStretch} from "./SnowCover";
import MathUtils from "~/lib/math/MathUtils";

const Cell = 40075016.68 / 2 ** 20;
const Yushan = MathUtils.degrees2meters(23.47, 120.9573);

/** One height tile after the other, meters above the sea at Mercator meters */
function createCover(getHeight: (x: number, z: number) => number): {cover: SnowCover; drop(): void; run(month: number, x?: number, z?: number): boolean} {
	const made: Map<string, Float32Array> = new Map();
	const jobs: (() => void)[] = [];
	let now = 0;
	let isThere = true;
	const make = (east: number, south: number, size: number, cell: number): {data: Float32Array} | null => {
		const key = `${size},${east},${south}`;

		if (!isThere) {
			return null;
		}

		if (!made.has(key)) {
			made.set(key, Float32Array.from({length: size * size}, (_, i) => {
				const half = 40075016.68 / 2 / cell;

				return getHeight((half - south * size - Math.floor(i / size) - 1) * cell, (east * size + i % size - half) * cell);
			}));
		}

		return {data: made.get(key)};
	};
	const cover = new SnowCover({
		terrainHeightProvider: {heightLoader: {getBitmap: (x: number, y: number) => make(x, y, 256, Cell)}},
		areaLoaders: {height1: {getLoadedTile: (x: number, y: number) => make(x, y, 512, Cell * 4)}}
	} as any, {add: (job: () => void) => jobs.push(job)} as any);

	return {
		cover,
		drop: (): void => { isThere = false; },
		run: (month, x = Yushan.x, z = Yushan.y): boolean => {
			const isOther = cover.update({x, z}, {x: 0, y: 0}, month, now += 1000);

			jobs.splice(0).forEach(job => job());

			return isOther;
		}
	};
}

const layers = (cover: SnowCover): number => (cover as any).picture.value.image.depth;

test('a cone: white on top in winter, green at its foot, and nothing of it in summer', () => {
	const peak = (x: number, z: number): number => Math.max(0, 3900 - Math.hypot(x - Yushan.x, z - Yushan.y) * 0.4);
	const {cover, run} = createCover(peak);

	expect(run(1)).toBe(false);
	// not right on the tip, which the wind sweeps
	expect(cover.getAmount(Yushan.x + 500, Yushan.y)).toBeGreaterThan(0.9);
	expect(cover.isSnowy(Yushan.x + 500, Yushan.y, true)).toBe(true);
	expect(cover.getAmount(Yushan.x + 5000, Yushan.y)).toBe(0);
	expect(layers(cover)).toBe(32);

	expect(run(7)).toBe(true);
	expect(cover.getAmount(Yushan.x + 500, Yushan.y)).toBe(0);
	expect(cover.isKnown(Yushan.x, Yushan.y)).toBe(true);
	// and the memory is given back
	expect(layers(cover)).toBe(1);
});

test('hills and plains never have a picture', () => {
	const {cover, run} = createCover(() => 2000);

	run(1);
	expect(layers(cover)).toBe(1);
	expect(cover.isKnown(Yushan.x, Yushan.y)).toBe(true);
	expect(cover.getAmount(Yushan.x, Yushan.y)).toBe(0);
});

test('a place is unknown until its heights are there, and a layer that is used again keeps nothing of the old place', () => {
	const {cover, drop, run} = createCover(() => 3800);

	run(1);
	expect(cover.getAmount(Yushan.x, Yushan.y)).toBeCloseTo(1);
	drop();
	// four tiles on, the same layer
	run(1, Yushan.x, Yushan.y + 4 * 256 * Cell);
	expect(cover.isKnown(Yushan.x, Yushan.y + 4 * 256 * Cell)).toBe(false);
	expect(cover.getAmount(Yushan.x, Yushan.y + 4 * 256 * Cell)).toBe(0);
});

test('the amount does not jump where two tiles meet', () => {
	const {cover, run} = createCover((x, z) => 2900 + (z - Yushan.y) * 0.02 + 150 * Math.sin(x / 700) + 150 * Math.sin(z / 900));
	const seam = Math.ceil(Yushan.y / Cell / 256) * 256 * Cell;

	run(1);

	for (let x = Yushan.x - 4000; x < Yushan.x + 4000; x += 300) {
		expect(Math.abs(cover.getAmount(x, seam - 0.5) - cover.getAmount(x, seam + 0.5))).toBeLessThan(0.02);
	}
});

test('heights stretch with the latitude', () => {
	expect(getStretch(Yushan.x)).toBeCloseTo(1 / Math.cos(23.47 * Math.PI / 180), 6);
});
