import * as fs from 'fs';
import * as path from 'path';
import {BridgeSegment, buildDecks, PieceFlags} from "~/lib/tile-processing/tile3d/bridges";
import getFootbridges from "~/lib/tile-processing/tile3d/footbridges";
import getHungDecks from "~/lib/tile-processing/tile3d/suspension";
import parseGLB from "~/app/objects/models/parseGLB";
import hangDeck, {Column, HungModels, HungShape} from "./suspension";

jest.mock('~/resources/config.json', () => ({__esModule: true, default: jest.requireActual('../../resources/config.json')}));
jest.mock('~/app/world/ModelLibrary', () => ({__esModule: true, default: {}}));

const Rules = {
	clearance: 0.5, overWater: 1.5, overRoad: 4.6, perLayer: 0, slope: 0.1, steepest: 0.35, minLength: 8, minWidth: 2.5, step: 4
};
const readModel = (name: string): any => {
	const data = fs.readFileSync(path.join(__dirname, '../../resources/library', name));

	return parseGLB(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
};
const models: HungModels = {tower: readModel('suspension_tower.glb'), rod: readModel('steel_cable.glb')};
const flat = (): number => 2;

/** One footbridge from x 100, tagged as the map has it */
function make(structure: string, length: number = 200, ground: (x: number, z: number) => number = flat, isWhole: boolean = true): BridgeSegment[] {
	const nodes = [{x: 100, y: 500}, {x: isWhole ? 100 + length : 1200, y: 500}];
	const osmReference = {type: 1, id: 1};
	const {pieces} = getFootbridges(
		[{nodes, osmReference, descriptor: {bridgeLayer: 1, ...(structure ? {bridgeStructure: structure} : {})}}],
		[{nodes, osmReference, descriptor: {type: 'path', pathType: 'footway', width: 3}}], [], 1000, 1, Rules
	);

	return buildDecks([{x: 0, z: 0, pieces}], ground, Rules, 1, () => false, Rules);
}

const hang = (segments: BridgeSegment[], ground: (x: number, z: number) => number = flat, scale: number = 1): {shape: HungShape; columns: Column[]} => {
	const shape: HungShape = {positions: [], uvs: [], colors: []};
	const [deck] = getHungDecks(segments, 0.3);

	return {shape, columns: hangDeck(deck, models, shape, scale, ground)};
};
const getHeights = (shape: HungShape, from: number, to: number): number[] =>
	shape.positions.filter((_, i) => i % 3 === 1 && shape.positions[i - 1] >= from && shape.positions[i - 1] <= to);

test('only what the map calls a suspension bridge hangs; older tiles say nothing and nothing changes', () => {
	expect(getHungDecks(make('suspension'), 0.3)).toHaveLength(1);

	for (const other of [undefined, 'arch', 'simple-suspension', 'cable-stayed']) {
		expect(getHungDecks(make(other), 0.3)).toEqual([]);
	}

	expect(make(undefined)).toEqual(make('suspension').map(segment => ({...segment, flags: segment.flags & ~PieceFlags.Hung})));
});

test('a bridge that goes on in a tile that is not here waits for it', () => {
	expect(getHungDecks(make('suspension', 0, flat, false), 0.3)).toEqual([]);
});

test('the deck is put together again from bank to bank', () => {
	const [{points, half}] = getHungDecks(make('suspension'), 0.3);
	const xs = points.map(([x]) => x);

	expect([Math.min(...xs), Math.max(...xs)]).toEqual([100, 300]);
	expect([...xs].sort((a, b) => a - b)).toEqual(xs[0] < xs[1] ? xs : [...xs].reverse());
	expect(half).toBeCloseTo(1.5);
});

test('towers stand beside the deck on both banks, and the cables hang between them without touching it', () => {
	const {shape, columns} = hang(make('suspension'));

	expect(shape.uvs.length / 2).toBe(shape.positions.length / 3);
	expect(shape.colors.length).toBe(shape.positions.length);
	expect(shape.positions.every(Number.isFinite)).toBe(true);
	expect(columns).toHaveLength(4);

	for (const {x, z, half} of columns) {
		expect(Math.min(Math.abs(x - 106), Math.abs(x - 294))).toBeLessThan(0.01);
		// nobody on the deck walks into one
		expect(Math.abs(z - 500) - half).toBeGreaterThan(1.5);
	}

	const top = Math.max(...getHeights(shape, 100, 112));

	expect(top - 2.5).toBeGreaterThan(188 * 0.09);
	// the cable is lowest half way: `low` above the deck, less its own thickness
	const middle = getHeights(shape, 196, 204);

	expect(Math.max(...middle)).toBeLessThan(4.2);
	expect(Math.min(...middle)).toBeGreaterThanOrEqual(2.4);
});

test('a short bridge still has room to walk through its towers, on slopes too', () => {
	for (const ground of [flat, (x: number): number => x / 10]) {
		const {shape, columns} = hang(make('suspension', 30, ground), ground);
		const [{x, top, bottom}] = columns;
		// the underside of the lower arch: the lowest corner between the columns that is above the deck
		const inner = shape.positions.map((_, i) => i).filter(i => i % 3 === 0 && Math.abs(shape.positions[i] - x) < 0.5 && Math.abs(shape.positions[i + 2] - 500) < 0.5)
			.map(i => shape.positions[i + 1]);

		expect(Math.min(...inner)).toBeGreaterThan(top - 0.6);
		expect(bottom).toBeLessThanOrEqual(ground(x) + 0.01);
	}
});

test('it waits for the ground of its banks', () => {
	const segments = make('suspension');

	expect(hang(segments, x => x < 95 ? null : 2).columns).toBeNull();
});
