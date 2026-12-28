import {readFileSync} from "fs";
import WalkCollision, {CollisionTile} from "./WalkCollision";
import {EntranceHalf, EntranceSteps, isStepTriangle} from "../../lib/game/entranceSteps";

// The model as StoreSystem hands it to the walking person, standing at the origin, its front to +z
function readModel(): number[][][] {
	const file = readFileSync('src/resources/models/metro_entrance.glb');
	const length = file.readUInt32LE(12);
	const json = JSON.parse(file.subarray(20, 20 + length).toString());
	const bin = file.subarray(28 + length);
	const read = (index: number): number[] => {
		const {bufferView, byteOffset = 0, componentType, count, type} = json.accessors[index];
		const view = json.bufferViews[bufferView];
		const size = type === 'VEC3' ? 3 : 1;
		const bytes = componentType === 5123 ? 2 : 4;
		const out: number[] = [];

		for (let i = 0; i < count; i++) {
			const at = (view.byteOffset ?? 0) + byteOffset + i * (view.byteStride ?? size * bytes);

			for (let j = 0; j < size; j++) {
				const from = at + j * bytes;

				out.push(componentType === 5126 ? bin.readFloatLE(from) :
					componentType === 5123 ? bin.readUInt16LE(from) : bin.readUInt32LE(from));
			}
		}

		return out;
	};

	return json.meshes.flatMap((mesh: {primitives: {attributes: {POSITION: number}; indices: number}[]}) => (
		mesh.primitives.flatMap(({attributes, indices}) => {
			const position = read(attributes.POSITION);
			const list = read(indices);

			return Array.from({length: list.length / 3}, (_, i) => (
				list.slice(i * 3, i * 3 + 3).map(v => position.slice(v * 3, v * 3 + 3))
			));
		})
	));
}

const triangles = readModel().filter(corners => corners.some(c => c[1] > 0.22) && !isStepTriangle(corners));
const tile: CollisionTile = {
	position: {x: 0, z: 0},
	extrudedMesh: {positions: new Float32Array(0)},
	shopTriangles: [new Float32Array(triangles.flat(2))],
	shopFloors: [...EntranceSteps.map(({back, front, height}) => ({
		floor: [
			[[-EntranceHalf, back], [EntranceHalf, back], [EntranceHalf, front]],
			[[-EntranceHalf, back], [EntranceHalf, front], [-EntranceHalf, front]]
		],
		floorHeight: height
	})), {floor: [[[-3.2, -3.8], [3.2, -3.8], [3.2, 3.8]], [[-3.2, -3.8], [3.2, 3.8], [-3.2, 3.8]]], floorHeight: 0.11}],
	instanceBuffers: new Map()
};
const collision = new WalkCollision(() => [tile], 100);

/** Walks along z in short steps and returns where one ends up and the highest the feet were */
function walk(x: number, from: number, to: number, feet: number): {x: number; z: number; feet: number; top: number} {
	const point = {x, z: from};
	let top = feet;

	for (let i = 0; i < Math.abs(to - from) / 0.05; i++) {
		const pushed = collision.push(point.x, point.z + Math.sign(to - from) * 0.05, feet, 0.4 / 1.1);

		point.x = pushed.x;
		point.z = pushed.z;
		feet = collision.getFloorHeight(point.x, point.z, feet) ?? 0;
		top = Math.max(top, feet);
	}

	return {...point, feet, top};
}

describe('the MRT entrance', () => {
	it('keeps nobody who was standing on it', () => {
		for (const x of [-1.23, -0.25, 1.07]) {
			expect(walk(x, -0.7, 3.4, 0.11).z).toBeGreaterThan(3.3);
		}
	});

	// the two escalators and the stairs
	for (const x of [-1.23, -0.25, 1.07]) {
		it(`is walked into and out of at ${x}`, () => {
			const down = walk(x, 3.4, -2.1, 0.11);

			expect(down.z).toBeLessThan(-1.6);
			expect(down.top).toBeCloseTo(0.75, 1);
			expect(down.feet).toBeLessThan(0.3);

			const out = walk(down.x, down.z, 3.4, down.feet);

			expect(out.z).toBeGreaterThan(3.3);
		});
	}
});
