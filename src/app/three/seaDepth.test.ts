// The shaders with plain numbers in the place of the nodes: what the sheet of waves, the ground and the swimmer go by has to agree
/* eslint-disable @typescript-eslint/explicit-function-return-type */
/* eslint-disable @typescript-eslint/no-explicit-any */
let mockShore: (x: number) => number = null;

jest.mock('three/tsl', () => {
	const get = (value: any): number => typeof value === 'number' ? value : value.value;
	const wrap = (value: number): any => {
		const node: any = {value};
		const all: Record<string, (...args: number[]) => number> = {
			add: a => node.value + a, sub: a => node.value - a, mul: a => node.value * a, div: a => node.value / a,
			max: a => Math.max(node.value, a), min: a => Math.min(node.value, a), oneMinus: () => 1 - node.value
		};

		for (const [name, work] of Object.entries(all)) {
			node[name] = (...args: any[]): any => wrap(work(...args.map(get)));
		}

		node.toVar = node.setGroup = (): any => node;
		node.assign = (next: any): void => {
			node.value = get(next);
		};
		node.greaterThan = (a: any): boolean => node.value > get(a);
		return node;
	};

	// the tests have one module for 'three/webgpu' and 'three/tsl'
	return {
		DataTexture: class {}, Vector2: class {}, RedFormat: 0, LinearFilter: 0,
		renderGroup: null, float: wrap, uniform: (value: any): any => wrap(typeof value === 'number' ? value : 0),
		exp: (a: any) => wrap(Math.exp(get(a))), max: (a: any, b: any) => wrap(Math.max(get(a), get(b))),
		smoothstep: (from: number, to: number, a: any) => {
			const t = Math.max(0, Math.min(1, (get(a) - from) / (to - from)));

			return wrap(t * t * (3 - 2 * t));
		},
		Fn: (work: () => any) => work, If: (is: boolean, work: () => void) => is && work(),
		vec2: (a: any) => a,
		// gives back the place, which the one below turns into the way to the land
		texture: (_: any, at: any) => ({level: () => ({r: {mul: () => wrap(at.shore)}})})
	};
});

import {getSeaRoom, getWaveDepth, getWayOut, readWaveDepth, SeaDepth, WaveReach} from "./seaDepth";
import {FineRings, RingCells} from "./ringGrid";
import {FieldStep} from "~/lib/scenery/seaField";
import {CellSize, LevelSquares} from "~/lib/earthworks/grid";

/** A place so far north of the camera; `mockShore` says how far it is from the land */
const place = (x: number): any => {
	const at = {shore: Math.min(255 * FieldStep, mockShore(x))};
	const same = {sub: (): any => same, div: (): any => ({y: {...at}, x: {...at}, ...at})} as any;
	const {float} = jest.requireMock('three/tsl');

	return {sub: same.sub, distance: () => float(Math.abs(x))};
};

/** The squares of the ground reach this far from the camera, and a bit, because they move two at a time */
const Rings = [...LevelSquares.map(squares => CellSize / squares), CellSize].map(square => ({square, reach: square * (RingCells / 2 + 2)}));

beforeEach(() => {
	(SeaDepth.share as any).value = 1;
});

test('the numbers are those of the ground', () => {
	expect(Rings.length).toBe(FineRings + 1);
});

test('the ground is lower than the deepest trough, whichever corners of its squares one is between', () => {
	// waves go down by 0.9 of their water at most, and the ground lies 0.15 below the still sea
	for (const coast of [0, 60, 130, 250, 420, 480, 560, 800]) {
		for (const side of [1, -1]) {
			mockShore = (x): number => Math.max(0, side * (x - coast));

			for (let x = 0; x < WaveReach; x += 3) {
				const trough = getWaveDepth(place(x), null).value * 0.9;

				// the coarse squares begin inside of the last fine ones
				for (const {square, reach} of Rings.filter((ring, i) =>
					x <= ring.reach && (i === 0 || x >= Rings[i - 1].reach * (i === FineRings ? 0.84 : 0.9) - ring.square))) {
					for (const corner of [x - square * Math.SQRT2, x + square * Math.SQRT2]) {
						const {float} = jest.requireMock('three/tsl');

						expect(getSeaRoom(place(corner), null, float(square)).value + 0.15).toBeGreaterThanOrEqual(trough);
					}
				}

				expect(reachOf(x)).toBe(true);
			}
		}
	}
});

const reachOf = (x: number): boolean => Rings.some(({reach}) => x <= reach);

test('nothing moves along the shore, on land and far out', () => {
	mockShore = (): number => 7;
	expect(getWaveDepth(place(0), null).value).toBe(0);
	mockShore = (): number => 120;
	expect(getWaveDepth(place(0), null).value).toBeGreaterThan(8);
	expect(getWaveDepth(place(WaveReach), null).value).toBe(0);
});

test('the open sea has waves up to where they end: the picture knows a way to the land that is long enough', () => {
	mockShore = (): number => 5000;

	for (let x = 0; x <= 600; x += 50) {
		expect(getWaveDepth(place(x), null).value).toBeGreaterThan(8);
	}

	expect(getWaveDepth(place(900), null).value).toBeGreaterThan(1);
});

test('the waves get lower little by little, not at one line', () => {
	const ways = [0, 250, 650, 1050].map(x => getWayOut(place(x), null, 15).value);

	expect(ways[0]).toBeGreaterThan(15);
	expect(ways[1]).toBeCloseTo(15);
	expect(ways[2]).toBeCloseTo(7.5);
	expect(ways[3]).toBeCloseTo(0);
});

test('a square of the ground with a corner near the land keeps its shape', () => {
	const {float} = jest.requireMock('three/tsl');

	for (const {square} of Rings) {
		mockShore = (): number => square * Math.SQRT2;
		expect(getSeaRoom(place(0), null, float(square)).value).toBe(0);
	}
});

test('the swimmer is lifted by the waves that are drawn', () => {
	for (const shore of [0, 5, 8, 12, 20, 45, 110]) {
		mockShore = (): number => shore;
		expect(readWaveDepth(shore, 1)).toBeCloseTo(getWaveDepth(place(0), null).value, 6);
	}
});
