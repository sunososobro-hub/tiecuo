import {cutHouse, CutHouse, cutTile, HouseCorner, SurfaceCorner, isEmptyCut, isOnWall, isOutdated, PlacedShop, putCut} from "./cutTown";
import Tile from "~/app/objects/Tile";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {ShopKinds} from "~/lib/game/shopKinds";
import cutAway from "~/lib/game/cutAway";

// the font and the list of models are not there in tests
jest.mock("~/app/render/textures/requestMeshTextures", () => ({requestExtrudedTextures: (): void => undefined}));
jest.mock("~/app/objects/TileLabelBuffers", () => ({}));

const wall = {ax: 0, az: 0, bx: 10, bz: 0, nx: 0, nz: 1};

test('a sign goes with the wall it hangs on, not with the wall of the house next door', () => {
	expect(isOnWall({walls: [wall]}, 5, 0.1, 0.6)).toBe(true);
	expect(isOnWall({walls: [wall]}, 12, 0.1, 0.6)).toBe(false);
	expect(isOnWall({walls: [wall]}, 5, 3, 0.6)).toBe(false);
});

function finish<T>(steps: Generator<void, T>): {value: T; count: number} {
	let step = steps.next();
	let count = 1;

	while (!step.done) {
		step = steps.next();
		count++;
	}

	return {value: step.value as T, count};
}

const {body} = ShopKinds.coffee;
const shop: PlacedShop = {
	x: 0, y: 0, z: 0, rotation: 0, half: body.platform, back: body.back, edge: body.edge, swaps: [], cuts: [], street: 1,
	body, scale: 1, tile: {x: 0, z: 0}
};

/** A flat roof of 40 x 40 m, in squares of a meter */
function createRoof(height: number): Float32Array {
	const corners: number[] = [];

	for (let x = -20; x < 20; x++) {
		for (let z = -20; z < 20; z++) {
			corners.push(...[[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]].flatMap(([i, k]) => [x + i, height, z + k]));
		}
	}

	return new Float32Array(corners);
}

/** Seen from above */
function getArea(read: (corner: number) => number[], count: number): number {
	let area = 0;

	for (let i = 0; i < count; i += 3) {
		const [a, b, c] = [read(i), read(i + 1), read(i + 2)];

		area += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
	}

	return area;
}

const footprint = body.half * 2 * (body.edge - body.back);

function createTile(): Tile {
	const tile = new Tile(0, 0);
	const positions = createRoof(3);
	const count = positions.length / 3;

	tile.position.set(0, 0, 0);
	tile.buildingOffsetMap.set(7, [0, count]);
	tile.buildingVisibilityMap.set(7, true);
	tile.extrudedMesh = {
		positions,
		addDisplayBufferPatch: (): void => undefined,
		data: {
			positionBuffer: positions, uvBuffer: new Float32Array(count * 2), normalBuffer: new Float32Array(count * 3),
			colorBuffer: new Uint8Array(count * 3), textureIdBuffer: new Uint8Array(count), localIdBuffer: new Uint32Array(count)
		}
	} as any;
	// one pole in the shop and one down the street
	tile.instanceBuffers.set('utilityPole', {
		rawLOD0: new Float32Array([0, 0, 0, 1, 0, 30, 0, 0, 1, 0]), rawLOD1: new Float32Array(0)
	} as any);

	return tile;
}

test('a tile is cut in many steps and changes only when the cut is put into it', () => {
	const tile = createTile();
	const {value: cut, count} = finish(cutTile(tile, 1, [shop]));

	expect(count).toBeGreaterThan(20);
	expect(tile.isBuildingVisible(7)).toBe(true);
	expect(tile.instanceBuffers.get('utilityPole').rawLOD0).toHaveLength(10);

	putCut(tile, cut);

	const left = tile.cutBuildings.get(7);

	expect(tile.isBuildingVisible(7)).toBe(false);
	expect(getArea(i => left[i].position, left.length)).toBeCloseTo(1600 - footprint, 1);
	expect(Array.from(tile.instanceBuffers.get('utilityPole').rawLOD0)).toEqual([30, 0, 0, 1, 0]);
});

test('what is cut already is not cut again, only for one more shop', () => {
	const tile = createTile();

	putCut(tile, finish(cutTile(tile, 1, [shop])).value);

	expect(isEmptyCut(finish(cutTile(tile, 1, [shop])).value)).toBe(true);

	const next = finish(cutTile(tile, 1, [shop, {...shop, x: 12}])).value;

	expect(getArea(i => next.buildings.get(7)[i].position, next.buildings.get(7).length)).toBeCloseTo(1600 - footprint * 2, 1);
});

test('a building of the next tile is left alone, until that tile leaves it to this one', () => {
	const tile = createTile();

	tile.hideBuilding(7);

	const {value: cut} = finish(cutTile(tile, 1, [shop]));

	expect(cut.buildings.size).toBe(0);
	expect(isOutdated(tile, cut)).toBe(false);
	tile.showBuilding(7);
	expect(isOutdated(tile, cut)).toBe(true);
});

test('a townhouse cut in steps is the same as one cut at once', () => {
	const position = createRoof(3);
	const count = position.length / 3;
	const model = {
		position, normal: new Float32Array(count * 3), uv: new Float32Array(count * 2), color: null,
		indices: Uint32Array.from({length: count}, (_, i) => i)
	} as ModelSourceBuffers;
	const house: CutHouse = {type: 'house0', x: 0, y: 0, z: 0, scale: 1, rotation: 0, shops: [shop]};
	const {value: corners, count: steps} = finish(cutHouse(house, model));
	const box = [[-1, 0, 0, body.half], [1, 0, 0, body.half], [0, 0, 1, -body.back], [0, 0, -1, body.edge], [0, -1, 0, body.top]] as const;
	const whole = cutAway(position, 3, [...box]);

	expect(steps).toBeGreaterThan(20);
	expect(corners.length / HouseCorner).toBe(whole.length / 3);
	expect(getArea(i => Array.from(corners.subarray(i * HouseCorner, i * HouseCorner + 3)), corners.length / HouseCorner))
		.toBeCloseTo(getArea(i => Array.from(whole.subarray(i * 3, i * 3 + 3)), whole.length / 3), 1);
	// kept until something changes
	expect(finish(cutHouse(house, model)).value).toBe(corners);
});

test('a townhouse with a shared surface keeps its UV and mask through the cut', () => {
	const position = createRoof(3);
	const count = position.length / 3;
	// both follow the place, so that they can be checked at corners that the cut has made
	const model = {
		position, normal: new Float32Array(count * 3), uv: new Float32Array(count * 2), color: null,
		indices: Uint32Array.from({length: count}, (_, i) => i),
		surface: {uv: Float32Array.from({length: count * 2}, (_, i) => position[Math.floor(i / 2) * 3 + (i % 2) * 2]), mask: new Float32Array(count).fill(1)}
	} as ModelSourceBuffers;
	const house: CutHouse = {type: 'house0', x: 0, y: 0, z: 0, scale: 1, rotation: 0, shops: [shop]};
	const {value: corners} = finish(cutHouse(house, model));

	expect(corners.length).toBeGreaterThan(0);

	for (let from = 0; from < corners.length; from += SurfaceCorner) {
		expect(corners[from + HouseCorner]).toBeCloseTo(corners[from], 3);
		expect(corners[from + HouseCorner + 1]).toBeCloseTo(corners[from + 2], 3);
		expect(corners[from + HouseCorner + 2]).toBeCloseTo(1, 5);
	}
});
