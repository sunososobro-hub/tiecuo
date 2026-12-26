import getLayerTable from "./layerTable";
import {FringeFlag, getGroundKind, getGroundRuns, GroundKind} from "./projectedRuns";
import {createRingGeometry, fillRing, RingCells, RingCorners} from "./ringGrid";
import {getOldEngineUrl, isThreeEngine, isWebGLForced} from "./engineChoice";
import thinOut from "./thinOut";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

test('the new engine draws unless the address asks for the old one', () => {
	expect(isThreeEngine('')).toBe(true);
	expect(isThreeEngine('?fly')).toBe(true);
	expect(isThreeEngine('?fly&engine=old')).toBe(false);
	expect(isThreeEngine('?fly&engine=three')).toBe(true);
	expect(isWebGLForced('?engine=three&gpu=webgl')).toBe(true);
	expect(isWebGLForced('?engine=three')).toBe(false);
});

test('a picture that is named twice is stored once', () => {
	expect(getLayerTable(['a', 'n', 'm', 'b', 'n', 'm'], 3)).toEqual({
		layers: ['a', 'n', 'm', 'b'],
		table: [[0, 1, 2], [3, 1, 2]]
	});
});

test('what lies on the ground keeps its order', () => {
	const {Grass, AsphaltRoad, ConcreteRoad, Manhole, RoadPaint, Shore} = ProjectedTextures;
	const ids = [Shore, Grass, Grass, AsphaltRoad, ConcreteRoad, Manhole, RoadPaint].flatMap(id => [id, id, id]);

	expect(getGroundRuns(new Uint8Array(ids))).toEqual([
		{kind: GroundKind.Water, start: 0, count: 3},
		{kind: GroundKind.Surface, start: 3, count: 6},
		{kind: GroundKind.Road, start: 9, count: 6},
		{kind: GroundKind.Surface, start: 15, count: 3},
		{kind: GroundKind.Paint, start: 18, count: 3}
	]);
	expect(getGroundRuns(new Uint8Array())).toEqual([]);
	// the ragged edge of a car park is asphalt too, that of a lawn is not
	expect(getGroundKind(ProjectedTextures.Asphalt + FringeFlag)).toBe(GroundKind.Road);
	expect(getGroundKind(Grass + FringeFlag)).toBe(GroundKind.Surface);
});

test('all triangles of the ground look up', () => {
	const {position, index} = createRingGeometry(2);

	for (let i = 0; i < index.length; i += 3) {
		const [a, b, c] = [0, 1, 2].map(k => position.subarray(index[i + k] * 3, index[i + k] * 3 + 3));

		expect((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])).toBe(1);
	}

	const hole = RingCells / 2 - 2;
	expect(index.length / 6).toBe(RingCells ** 2 * 2 - hole ** 2);
});

test('the edge of a ring takes the shape of the coarser ring', () => {
	const ring = new Float32Array(RingCorners ** 2 * 4);
	const coarse = new Float32Array(RingCorners ** 2 * 4);
	const height = (x: number, z: number): number => Math.sin(x * 0.7) * 5 + Math.cos(z * 1.3 + x) * 3;
	const at = (data: Float32Array, x: number, z: number, k: number): number => data[(z * RingCorners + x) * 4 + k];

	fillRing(ring, 0, -64, 36, 1, height);
	fillRing(coarse, 0, -32, 18, 2, (x, z) => height(x * 2, z * 2));

	for (let z = 0; z < RingCells; z++) {
		for (let x = 0; x < RingCells; x++) {
			// the coarse ring between its corners, on its own diagonals
			const [cx, cz] = [x >> 1, z >> 1];
			const [u, v] = [(x & 1) / 2, (z & 1) / 2];
			const corner = (dx: number, dz: number): number => at(coarse, cx + dx, cz + dz, 0);
			const middle = (cx + cz) % 2 === 0 ? (corner(0, 0) + corner(1, 1)) / 2 : (corner(1, 0) + corner(0, 1)) / 2;
			const expected = u && v ? middle : corner(0, 0) + (corner(1, 0) - corner(0, 0)) * u + (corner(0, 1) - corner(0, 0)) * v;

			expect(at(ring, x, z, 1)).toBeCloseTo(expected, 4);
		}
	}
});

test('what is too small to see is left out, the rest comes in bands from near to far', () => {
	const near = [0, 0, 100, 1, 0];
	const far = [0, 0, 900, 1, 0];
	const farAndBig = [0, 0, 900, 5, 0];
	const eye = {x: 0, y: 0, z: 0};
	const all = new Float32Array([...far, ...farAndBig, ...near]);
	const {instances, counts} = thinOut(all, 5, 0.5, eye, 0.0015, [50, 200]);

	expect(Array.from(instances)).toEqual([...near, ...farAndBig]);
	expect(counts).toEqual([0, 1]);
	expect(thinOut(all, 5, 0.5, eye, 0, []).instances).toEqual(all);
});

it('falls back to the old engine at the same place', () => {
	const url = getOldEngineUrl('https://tiecuo.pages.dev/?fly&engine=three#24.9,121.1,25,0,250');

	expect(isThreeEngine(new URL(url).search)).toBe(false);
	expect(new URL(url).searchParams.has('fly')).toBe(true);
	expect(new URL(url).hash).toBe('#24.9,121.1,25,0,250');
});
