import {buildDecks, DeckIndex, getBridgePieces, getParapetSpans} from "~/lib/tile-processing/tile3d/bridges";
import WalkCollision from "~/app/controls/WalkCollision";

const Rules = {clearance: 5, perLayer: 4, slope: 0.1, minLength: 40};
const way = (id: number, points: number[][], layer = 1): any => ({
	nodes: points.map(([x, y]) => ({x, y})),
	osmReference: {type: 2, id},
	descriptor: {pathType: 'roadway', width: 8, bridgeLayer: layer}
});
const pieces = (ways: any[], size = 1000): Float32Array => getBridgePieces(ways, ways, size, 1);
const flat = (_x?: number): number => 2;
const deck = (tiles: {x: number; z: number; pieces: Float32Array}[], ground: (x: number) => number = flat): DeckIndex =>
	new DeckIndex(buildDecks(tiles, ground, Rules, 1));

test('a deck leaves the ground at its two ends and rises to the clearance between', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}]);

	expect(index.getHeights(100, 100)[0]).toBeCloseTo(2);
	expect(Math.max(...index.getHeights(200, 100))).toBeCloseTo(7);
	expect(Math.max(...index.getHeights(300, 100))).toBeCloseTo(2);
	expect(index.getHeights(200, 120)).toEqual([]);
});

test('a bridge cut by the edge of a tile is one bridge, and no end while the neighbour is missing', () => {
	const west = {x: 0, z: 0, pieces: pieces([way(1, [[800, 100], [1100, 100]])])};
	const east = {x: 1000, z: 0, pieces: pieces([way(1, [[-200, 100], [100, 100]])])};

	expect(Math.max(...deck([west]).getHeights(999, 100))).toBeCloseTo(7);
	expect(Math.max(...deck([west, east]).getHeights(1000, 100))).toBeCloseTo(7);
	expect(Math.max(...deck([west, east]).getHeights(810, 100))).toBeCloseTo(3);
});

test('over a valley the deck stays level with its ends', () => {
	const valley = (x: number): number => x > 110 && x < 290 ? -20 : 10;
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}], valley);

	expect(Math.max(...index.getHeights(200, 100))).toBeCloseTo(15);
});

test('a culvert stays flat, a bridge whose ground is not known waits, and only roads go over', () => {
	expect(deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [120, 100]])])}]).segments).toEqual([]);
	expect(deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}], () => null).segments).toEqual([]);
	expect(getBridgePieces([way(1, [[0, 0], [1, 1]])], [], 1000, 1).length).toBe(0);
});

test('somebody walks up the ramp onto the deck, and under it stays on the ground', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}]);
	const collision = new WalkCollision(() => [], 1000);
	collision.decks.push((x, z) => index.getHeights(x, z));
	let feet = 2;

	for (let x = 100; x <= 200; x += 0.25) {
		feet = collision.getFloorHeight(x, 100, feet) ?? 2;
	}

	expect(feet).toBeCloseTo(7);
	expect(collision.getFloorHeight(200, 100, 2)).toBeNull();
});

test('no parapet stands on the roadway of a deck that forks off', () => {
	const fork = [way(1, [[100, 100], [200, 100], [300, 100]]), way(2, [[200, 100], [300, 150]])];
	const index = deck([{x: 0, z: 0, pieces: pieces(fork)}]);
	let checked = 0;

	for (const segment of index.segments) {
		const {ax, az, bx, bz, half} = segment;
		const length = Math.hypot(bx - ax, bz - az);

		for (const side of [1, -1]) {
			for (const [from, to] of getParapetSpans(index, segment, side, 1)) {
				for (let t = from; t <= to; t += 0.01) {
					const x = ax + (bx - ax) * t - (bz - az) / length * half * side;
					const z = az + (bz - az) * t + (bx - ax) / length * half * side;

					expect(index.getHeights(x, z, segment, 0.5)).toEqual([]);
					checked++;
				}
			}
		}
	}

	expect(checked).toBeGreaterThan(1000);
});
