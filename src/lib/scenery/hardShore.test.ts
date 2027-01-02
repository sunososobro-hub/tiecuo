import {finish} from "~/lib/steps";
import {ArmourHeap, getEdgeLines, getStruckFaces, isOpenWater} from "~/lib/scenery/hardShore";
import {readShoreLand, ShoreAround, ShoreCell, ShoreLand, ShoreSquares, workShoreLand} from "~/lib/scenery/shoreLand";
import {SeaConfig} from "~/lib/scenery/seaState";

/** The sea is in the west (z below 0), a quay two meters high in the east */
const quay: ShoreAround = {
	isSea: (_, z) => z < 0, isBelowWall: (_, z) => z > -3, getLand: (_, z) => z < 0 ? -0.15 : 2, isHard: () => true, walls: [], getFloor: () => null, scale: 1,
	isOpen: () => true
};
const work = (around: Partial<ShoreAround> = {}): ShoreLand => finish(workShoreLand({x: 0, z: 0}, {...quay, ...around}, SeaConfig.surf));

test('the sea stands deep at a quay with open sea, and ends at its face', () => {
	const land = work();

	expect(land.hasBeach).toBe(true);
	expect(readShoreLand(land, 1, -1)).toBeLessThan(-1.5);
	expect(readShoreLand(land, 1, -0.1)).toBeLessThan(-1.5);
	expect(readShoreLand(land, 1, 1.5)).toBeGreaterThan(2);

	expect(land.faces.length).toBeGreaterThan(50);
	expect(land.faces.every(({kind, top, az, bz}) => kind === 'wall' && top === 2 && Math.abs(az) < 0.7 && Math.abs(bz) < 0.7)).toBe(true);
	// x to the north, z to the east: water on the side of (az - bz, bx - ax) is in the west where bx < ax
	expect(land.faces.every(({ax, bx}) => bx < ax)).toBe(true);
});

test('only the ground at the foot of a quay goes down, not its top', () => {
	const {quay: isQuay, room, ground} = work();
	const side = ShoreSquares + 1;

	for (let i = 0; i < room.length; i++) {
		const z = (i % side - ShoreSquares / 2) * ShoreCell;

		if (z > ShoreCell) {
			expect([room[i], ground[i]]).toEqual([0, 2]);
		}

		if (z < -12 || z > 6) {
			expect(isQuay[i]).toBe(0);
		}
	}
});

test('nothing flies up in a harbour, and no waves get there', () => {
	const land = work({isOpen: () => false});

	expect(land.faces).toEqual([]);
	expect(land.hasBeach).toBe(false);
});

test('tetrapods stand in the way of the water and are struck on the side of the sea', () => {
	const armour = [-2, -4, -6].flatMap(z => Array.from({length: 40}, (_, i) => ({x: (i - 20) * 2, z, radius: 1.3, top: 1.8 + z * 0.25})));
	const land = work({armour});
	const pieces = land.faces.filter(({kind}) => kind === 'armour');

	expect(readShoreLand(land, 0, -4)).toBeGreaterThan(0.7);
	// between two blocks at the edge as well
	expect(Math.max(...[-6, -5.5, -5, -4.5, -4].map(z => readShoreLand(land, 1, z)))).toBeGreaterThan(1);
	expect(pieces.length).toBeGreaterThan(20);
	// of a heap 80 units long, no piece behind it by the quay
	expect(pieces.filter(({ax, az}) => Math.abs(ax) < 30 && az > -3.5)).toEqual([]);
	expect(land.faces.filter(({kind, ax}) => kind === 'wall' && Math.abs(ax) < 30)).toEqual([]);
});

test('a heap out in the sea, with no land near it, is struck on both sides', () => {
	const armour = [-1, 1].flatMap(z => Array.from({length: 30}, (_, i) => ({x: (i - 15) * 2, z, radius: 1.3, top: 1.7})));
	const land = work({isSea: () => true, isBelowWall: (x, z) => Math.abs(z) < 3 && Math.abs(x) < 32, getLand: () => -0.15, armour});

	expect(land.hasBeach).toBe(true);
	expect(readShoreLand(land, 0, -5)).toBeGreaterThan(-2.6);
	expect(land.faces.some(({ax, bx}) => bx < ax) && land.faces.some(({ax, bx}) => bx > ax)).toBe(true);
});

test('by rock the water is deep sooner, and it is struck; by sand nothing is', () => {
	const natural: Partial<ShoreAround> = {isBelowWall: () => false, isHard: () => false, getLand: (_, z) => z < 0 ? -0.15 : z * 0.1};
	const [rock, sand] = [work({...natural, isRock: () => true}), work(natural)];

	expect(rock.faces.length).toBeGreaterThan(50);
	expect(rock.faces.every(({kind}) => kind === 'rock')).toBe(true);
	expect(sand.faces).toEqual([]);
	expect(readShoreLand(rock, 0, -4)).toBeLessThan(readShoreLand(sand, 0, -4) - 0.5);
	expect(readShoreLand(rock, 0, 4)).toBeGreaterThan(readShoreLand(sand, 0, 4) + 0.5);
});

test('a wall against the sea is struck on the side of the water, whichever way the map drew it', () => {
	const natural: Partial<ShoreAround> = {isBelowWall: () => false, isHard: () => false, getLand: () => 0};

	for (const wall of [[-30, 1, 30, 1, 4], [30, 1, -30, 1, 4]]) {
		const {faces, hard} = work({...natural, seaWalls: [wall]});

		expect(faces).toHaveLength(1);
		expect(faces[0]).toMatchObject({kind: 'wall', top: 4, ax: 30, bx: -30});
		expect(hard.some(Boolean)).toBe(true);
	}

	expect(work({...natural, seaWalls: [[-30, 12, 30, 12, 4]]}).faces).toEqual([]);
});

test('no water gets into a house', () => {
	const land = work({isHouse: (_, z) => z > 2 && z < 10});

	expect(readShoreLand(land, 0, 5)).toBeGreaterThan(20);
});

test('open water is where a quarter of all ways go far out', () => {
	expect(isOpenWater(0, -2, (_, z) => z < 0, 12, 300)).toBe(true);
	// a basin with a mouth
	expect(isOpenWater(0, 0, (x, z) => Math.max(Math.abs(x), Math.abs(z)) < 60 || z < 0 && Math.abs(x) < 20, 12, 300)).toBe(false);
});

test('a heap is as high as the highest block there', () => {
	const heap = new ArmourHeap([{x: 0, z: 0, radius: 1, top: 1}, {x: 0.5, z: 0, radius: 1, top: 2}]);

	expect(heap.getTop(0.5, 0)).toBe(2);
	expect(heap.getTop(9, 9)).toBe(-Infinity);
	expect(new ArmourHeap([]).isEmpty).toBe(true);
});

test('the lines around an island of land have the water outside', () => {
	const side = 20;
	const field = Float32Array.from({length: side ** 2}, (_, i) => Math.hypot(Math.floor(i / side) - 10, i % side - 10) - 5);
	const lines = getEdgeLines(field, side, 1, [0, 0]);

	expect(lines.length).toBeGreaterThan(20);

	for (const [ax, az, bx, bz] of lines) {
		const [x, z] = [(ax + bx) / 2, (az + bz) / 2];

		expect(Math.hypot(x - 10, z - 10)).toBeCloseTo(5, 0);
		expect((x - 10) * (az - bz) + (z - 10) * (bx - ax)).toBeGreaterThan(0);
	}
});

test('only what looks at the waves is struck, not the side behind a breakwater', () => {
	// water in the west of the first (z below 0) and in the east of the second
	const [west, east] = [{ax: 1, az: 0, bx: -1, bz: 0}, {ax: -1, az: 0, bx: 1, bz: 0}].map(line => ({...line, kind: 'wall' as const, top: 2}));

	expect(getStruckFaces([west, east], [0, 1])).toEqual([west]);
	expect(getStruckFaces([west, east], [0, -1])).toEqual([east]);
	expect(getStruckFaces([west, east], [1, 0])).toEqual([west, east]);
});
