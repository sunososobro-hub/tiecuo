import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {createFlatModel, FlatBorder, FlatPlants, loadFlatPlant} from "./flatPlants";
import {Tile3DInstanceLODConfig, Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import ModelLibrary from "~/app/world/ModelLibrary";
import openPicture from "~/app/world/openPicture";

jest.mock("~/app/world/openPicture", () => ({__esModule: true, default: jest.fn()}));
jest.mock("~/app/world/ModelLibrary", () => ({__esModule: true, default: {loadRemote: jest.fn()}}));

const box = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 7, 1));
const names = Object.keys(FlatPlants) as Tile3DInstanceType[];

/** A border as the game has it on foot, with everything on the screen */
const createBorder = (pixels: number = 900): FlatBorder => {
	const border = new FlatBorder();

	border.update({x: 0, y: 2, z: 0}, 60, pixels);
	names.forEach(name => border.setShown(name));

	return border;
};

test.each(names)('%s is four triangles that stand on the ground', name => {
	const {position, normal, uv, indices, boundingBox} = createFlatModel(FlatPlants[name], box);
	const heights = Array.from(position).filter((_, i) => i % 3 === 1);

	expect(indices.length / 3).toBe(4);
	expect(boundingBox).toBe(box);
	expect(Math.min(...heights)).toBeCloseTo(0);
	expect(Math.max(...heights)).toBeCloseTo(FlatPlants[name].side);
	expect(Array.from(uv).every(value => value % 2 >= 0 && value % 2 <= 1)).toBe(true);

	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = [0, 1, 2].map(k => new Vec3(...Array.from(position.slice(indices[i + k] * 3, indices[i + k] * 3 + 3)) as [number, number, number]));
		const [p, q] = [Vec3.sub(b, a), Vec3.sub(c, a)];
		const front = [p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x];

		// the front is where the normal looks, or the light comes from the wrong side
		expect(front.reduce((sum, value, k) => sum + value * normal[indices[i] * 3 + k], 0)).toBeGreaterThan(0);
	}
});

test.each(names)('%s is flat only where it is about 48 pixels high, and in one level at every distance', name => {
	const border = createBorder();
	const plant = FlatPlants[name];
	const distance = border.getDistance(plant);

	expect(plant.side * plant.largest / distance * 450 / Math.tan(Math.PI / 6)).toBeCloseTo(48);

	const levels = (Object.keys(Tile3DInstanceLODConfig) as Tile3DInstanceType[]).filter(level => Tile3DInstanceLODConfig[level].source === name);

	for (const metres of [1, 60, 100, 130, 200, 400, 850]) {
		const drawn = levels.filter(level => {
			const [from, to] = border.getRange(level, name, Tile3DInstanceLODConfig[level].range);

			return metres >= from && metres < to;
		});

		expect(drawn).toHaveLength(1);
		expect(drawn[0] === plant.flat).toBe(metres >= distance);
	}
});

test('the models stay until the flat ones are on the screen, and for good when those never come', () => {
	const border = new FlatBorder();

	border.update({x: 0, y: 2, z: 0}, 60, 900);
	expect(border.getRange('acaciaFar', 'acacia', [80, 900])).toEqual([80, 900]);
	// asked for already, or they would never be loaded
	expect(border.getRange('acaciaFlat', 'acacia', [900, 900])[0]).toBeLessThan(900);

	border.giveUp('acacia');
	expect(border.getRange('acaciaFar', 'acacia', [80, 900])).toEqual([80, 900]);
	expect(border.getRange('acaciaFlat', 'acacia', [900, 900])[0]).toBe(Infinity);
});

test('the border does not move with every step, nor with small changes of the picture', () => {
	const border = createBorder();
	const before = border.getDistance(FlatPlants.acacia);

	for (const x of [4, 0, -4, 3, 0]) {
		border.update({x, y: 2, z: 0}, 60, 900);
		expect(border.eye.x).toBe(0);
	}

	border.update({x: 12, y: 2, z: 0}, 60, 950);
	expect(border.eye.x).toBeCloseTo(7);
	expect(border.getDistance(FlatPlants.acacia)).toBe(before);

	// a long lens makes them larger
	border.update({x: 12, y: 2, z: 0}, 20, 900);
	expect(border.getDistance(FlatPlants.acacia)).toBeGreaterThan(before * 2);

	// somewhere else altogether
	border.update({x: 5000, y: 2, z: 0}, 60, 900);
	expect(border.eye.x).toBe(5000);
});

test('a picture that does not come or cannot be read leaves the plant as it was', async () => {
	const object = new GenericInstancedObject({
		position: new Float32Array(9), normal: new Float32Array(9), uv: new Float32Array(6), indices: new Uint32Array(3), boundingBox: box
	});
	const {model} = object;

	(ModelLibrary.loadRemote as jest.Mock).mockRejectedValueOnce(new Error('gone')).mockResolvedValue(new ArrayBuffer(1));
	(openPicture as jest.Mock).mockResolvedValue({width: 128, height: 128});
	await expect(loadFlatPlant(FlatPlants.acacia, object)).rejects.toThrow('gone');

	(openPicture as jest.Mock).mockReset().mockRejectedValue(new Error('unreadable'));
	await expect(loadFlatPlant(FlatPlants.acacia, object)).rejects.toThrow('unreadable');
	expect([object.model, object.picture, object.foliage]).toEqual([model, null, 0]);

	(openPicture as jest.Mock).mockReset().mockResolvedValue({width: 128, height: 128});
	await loadFlatPlant(FlatPlants.acacia, object);
	expect(object.foliage).toBe(2);
	expect(object.model.indices.length / 3).toBe(4);
});
