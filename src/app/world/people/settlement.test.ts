import Settlement, {Home, SettlementTile} from "./Settlement";
import Crowd, {Town} from "./Crowd";
import measureBuilding from "./measureBuilding";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";

// one tile with one 10 x 10 building at its corner
const tile: SettlementTile = {
	position: {x: 0, z: 0},
	extrudedMesh: {positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 0, 10])},
	buildingOffsetMap: new Map([[1, [0, 3]]]),
	instanceBuffers: new Map()
};
const town = new Settlement(() => [tile], 600, 20);

test('people are allowed only near a building', () => {
	expect(town.allows(25, 5)).toBe(true);
	expect(town.allows(60, 60)).toBe(false);
	expect(town.count(5, 5, 45)).toBe(1);
});

test('the crowd never walks into open country, and a lone house has few people', () => {
	const crowd = new Crowd(4, Math.random, town);

	for (let i = 0; i < 2000; i++) {
		crowd.update(5, 5, 1, 0.1);

		for (const walker of crowd.walkers.filter(w => !w.hidden)) {
			expect(town.allows(walker.x, walker.z)).toBe(true);
		}
	}

	const shown = crowd.walkers.filter(w => !w.hidden).length;
	expect(shown).toBeGreaterThan(0);
	expect(shown).toBeLessThanOrEqual(2);
});

test('nobody where there is no building', () => {
	const crowd = new Crowd(4, Math.random, town);
	crowd.update(400, 400, 1, 0.1);

	expect(crowd.walkers.every(w => w.hidden)).toBe(true);
});

/** Triangles of a flat-roofed box */
function box(x: number, z: number, w: number, d: number, bottom: number, top: number, roof: boolean = true): number[] {
	const corners = [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
	const walls = corners.flatMap(([ax, az], i) => {
		const [bx, bz] = corners[(i + 1) % 4];

		return [ax, bottom, az, bx, bottom, bz, bx, top, bz, ax, bottom, az, bx, top, bz, ax, top, az];
	});
	const [a, b, c, e] = corners.map(([px, pz]) => [px, top, pz]);

	return roof ? [...walls, ...a, ...b, ...c, ...a, ...c, ...e] : walls;
}

test('the size of a building is read back from its mesh', () => {
	const scale = 1.1;
	const mesh = new Float32Array(box(5, 5, 11, 8.8, 0, 9.9 * scale));
	const {area, levels} = measureBuilding(mesh, 0, mesh.length / 3, scale);

	expect(area).toBeCloseTo(80, 3);
	expect(levels).toBe(3);
});

test('steel on the roof and walls in the ground are not floors', () => {
	const steel = box(0, 0, 10, 8, 9.9, 13.4);
	const body = [...box(0, 0, 10, 8, -4, 0, false), ...box(0, 0, 10, 8, 0, 9.9)];
	const mesh = new Float32Array([...body, ...steel]);
	const textures = new Uint8Array(mesh.length / 3).fill(ExtrudedTextures.RoofMetal, body.length / 3);
	const {area, levels} = measureBuilding(mesh, 0, mesh.length / 3, 1, textures);

	expect(area).toBeCloseTo(80, 3);
	expect(levels).toBe(3);
});

describe('people with a home', () => {
	// two rows of townhouses along a street
	const meshes = Array.from({length: 20}, (_, i) => box(200 + (i % 10) * 6, i < 10 ? 200 : 220, 5, 12, 0, 9.9));
	const makeTile = (x: number): SettlementTile => ({
		position: {x, z: 0},
		extrudedMesh: {positions: new Float32Array(meshes.flat())},
		buildingOffsetMap: new Map(meshes.map((mesh, i) => [2 ** 51 + 1000 + i, [i * mesh.length / 3, mesh.length / 3]])),
		instanceBuffers: new Map()
	});
	const makeTown = (tiles: SettlementTile[]): Town => {
		const settlement = new Settlement(() => tiles, 600, 20);

		return {
			allows: (x, z) => settlement.allows(x, z),
			count: (x, z, radius) => settlement.count(x, z, radius),
			getHomes: (x, z, radius) => settlement.getHomes(x, z, radius),
			isHomesOnly: () => true
		};
	};
	const names = (crowd: Crowd): string[] => crowd.walkers.filter(w => !w.hidden)
		.map(w => `${w.resident.id} ${w.look}`).sort();

	test('everybody on the street lives nearby, once, and stays around home', () => {
		// the second tile is the same place loaded twice, like a building on the edge of two tiles
		const crowd = new Crowd(24, Math.random, makeTown([makeTile(0), makeTile(0)]));

		for (let i = 0; i < 3000; i++) {
			crowd.update(230, 216, 1, 0.1);

			for (const {hidden, resident, x, z} of crowd.walkers) {
				if (!hidden) {
					expect(Math.hypot(x - resident.home.x, z - resident.home.z)).toBeLessThan(23);
				}
			}
		}

		expect(names(crowd).length).toBeGreaterThan(5);
		expect(new Set(names(crowd)).size).toBe(names(crowd).length);
	});

	test('going away and coming back, the same people are there, also after the tile was loaded anew', () => {
		const tiles = [makeTile(0)];
		const crowd = new Crowd(24, Math.random, makeTown(tiles));
		const visit = (x: number): string[] => {
			for (let i = 0; i < 30; i++) {
				crowd.update(x, 216, 1, 0.1);
			}

			return names(crowd);
		};
		const before = visit(230);

		expect(visit(450)).toEqual([]);
		tiles[0] = makeTile(0);
		expect(visit(230)).toEqual(before);
	});
});

test('a townhouse made of parts is a home too, the same one after the tile was loaded anew', () => {
	const makeTile = (): SettlementTile => ({
		position: {x: 13486000, z: 2866000},
		extrudedMesh: {positions: new Float32Array(0)},
		// a street of houses, wall to wall, all facing +x
		instanceBuffers: new Map([
			['house3', {rawLOD0: new Float32Array(Array.from({length: 40}, (_, i) => [100, 5, 100 + i * 4.5, 1, Math.PI / 2]).flat())}],
			['utilityPole', {rawLOD0: new Float32Array([100, 5, 100, 1, 0])}]
		])
	});
	const find = (): Home[] => new Settlement(() => [makeTile()], 600, 20).getHomes(13486100, 2866190, 300);
	const homes = find();

	expect(find()).toEqual(homes);
	expect(homes.length).toBe(40);
	expect(homes.every(home => home.residents.length > 0)).toBe(true);
	expect(new Set(homes.flatMap(home => home.residents.map(r => r.id))).size)
		.toBe(homes.reduce((sum, home) => sum + home.residents.length, 0));
	// the front is at x = 100, the house is behind it
	expect(homes[0].x).toBeCloseTo(13486094);
	expect(homes[0].halfX).toBeCloseTo(6);
	expect(homes[0].halfZ).toBeCloseTo(2.25);
});

test('a tile is built over several frames when there is a budget (#927)', () => {
	const slow = new Settlement(() => [tile], 600, 20, 1, 0);

	// nothing may be spent: the tile stays as good as not loaded
	expect(slow.allows(25, 5)).toBe(false);

	const later = new Settlement(() => [tile], 600, 20, 1, 1000);
	later.startFrame();
	expect(later.allows(25, 5)).toBe(true);
});
