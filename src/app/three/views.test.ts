jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
import * as THREE from 'three/webgpu';
import {installDrawParts, joinRanges} from "./drawParts";
import sortViews, {InstanceShape, Viewer} from "./sortViews";
import ShadowViews, {prepareCamera, prepareShadowCamera, setViews} from "./views";
import {getHousePieces} from "./vertexPacking";

test('pieces with little between them are one draw', () => {
	expect(joinRanges([])).toEqual([]);
	expect(joinRanges([{start: 0, count: 300}, {start: 300, count: 600}, {start: 1200, count: 30}, {start: 90000, count: 3}]))
		.toEqual([0, 1230, 90000, 3]);
});

describe('parts of a mesh', () => {
	const make = (isWebGPUBackend: boolean): any => {
		const calls: any[] = [];
		const pass = {draw: (...a: number[]): any => calls.push(a), drawIndexed: (...a: number[]): any => calls.push(['indexed', ...a]), setPipeline: jest.fn()};
		// as WebGPUBackend does it
		const backend = {isWebGPUBackend, _draw(object: any, info: any, _d: any, pipeline: any, _b: any, _v: any, params: any, to: any): void {
			to.setPipeline(pipeline);

			if (object.isIndexed) {
				to.drawIndexed(params.vertexCount, params.instanceCount, params.firstVertex, 0, 0);
			} else {
				to.draw(params.vertexCount, params.instanceCount, params.firstVertex, 0);
			}

			info.render.drawCalls++;
			info.render.triangles += params.vertexCount / 3;
		}};
		const info = {render: {drawCalls: 0, triangles: 0}};
		const draw = (parts: any, isIndexed: boolean = false): void => backend._draw(
			{geometry: {userData: {parts}}, isIndexed}, info, null, 'pipeline', null, null, {vertexCount: 90, instanceCount: 7, firstVertex: 0}, pass
		);

		return {backend, calls, pass, info, draw, isInstalled: installDrawParts({backend})};
	};

	test('are drawn one by one, and counted', () => {
		const {calls, pass, info, draw} = make(true);

		draw({ranges: [0, 9, 60, 30]});
		expect(calls).toEqual([[9, 7, 0, 0], [30, 7, 60, 0]]);
		expect(info.render).toEqual({drawCalls: 2, triangles: 13});
		expect(pass.setPipeline).toHaveBeenCalledWith('pipeline');
	});

	test('also those of a mesh with an index', () => {
		const {calls, info, draw} = make(true);

		draw({ranges: [0, 9, 60, 30]}, true);
		expect(calls).toEqual([['indexed', 9, 7, 0, 0, 0], ['indexed', 30, 7, 60, 0, 0]]);
		expect(info.render).toEqual({drawCalls: 2, triangles: 13});
	});

	test('may start at a later instance', () => {
		const {calls, draw} = make(true);

		draw({firstInstance: 5}, true);
		draw(undefined, true);
		expect(calls).toEqual([['indexed', 90, 7, 0, 0, 5], ['indexed', 90, 7, 0, 0, 0]]);
	});

	test('are left alone on WebGL2', () => {
		expect(make(true).isInstalled).toBe(true);
		expect(make(false).isInstalled).toBe(false);
	});
});

test('a mesh is on the layers of those who see it', () => {
	const [camera, near, far] = [new THREE.PerspectiveCamera(), new THREE.OrthographicCamera(), new THREE.OrthographicCamera()];
	const mesh = new THREE.Mesh();

	prepareCamera(camera);
	prepareShadowCamera(near, 0);
	prepareShadowCamera(far, 1);

	const seenBy = (): boolean[] => [camera, near, far].map(({layers}) => mesh.visible && mesh.layers.test(layers));

	expect(seenBy()).toEqual([true, true, true]);

	for (const [views, seen] of [[0, [false, false, false]], [1, [true, false, false]], [2, [false, true, false]], [5, [true, false, true]]] as [number, boolean[]][]) {
		setViews(mesh, views);
		expect(seenBy()).toEqual(seen);
	}
});

test('every view gets its own instances', () => {
	const shape: InstanceShape = {stride: 5, radius: 1, reach: 1, isStretched: false};
	// one ahead, one behind, one far ahead and one too small
	const all = new Float32Array([[0, 0, -400, 1, 7], [0, 0, 60, 1, 8], [0, 0, -20, 1, 9], [0, 0, -30, 0.001, 6]].flat());
	const viewer: Viewer = {
		eye: {x: 0, y: 0, z: 0}, planes: [[0, 0, -1, 0]], smallest: 0.0015, step: 3, turn: 0.03, texels: [0.2, 4],
		getMaps: (_x, _y, z) => (Math.abs(z) < 100 ? 2 : 0) | 4
	};
	const {instances, starts, counts} = sortViews(all, shape, viewer);
	const names = (view: number): number[] => Array.from({length: counts[view]}, (_, i) => instances[(starts[view] + i) * 5 + 4]);

	// the near one first
	expect(names(0)).toEqual([9, 7]);
	// also what is behind the camera
	expect(names(1)).toEqual([8, 9]);
	// smaller than a pixel of that map
	expect(names(2)).toEqual([]);
	expect(instances.length).toBe(4 * 5);
});

test('a grove has fewer plants in the distance, always the same ones', () => {
	const shape: InstanceShape = {stride: 5, radius: 5, reach: 10, isStretched: false};
	const row = (z: number): number[][] => Array.from({length: 300}, (_, i) => [i, 0, z, 1, i * 0.7]);
	const pick = (z: number, sparseFrom?: number): number[] => {
		const {instances, counts} = sortViews(new Float32Array(row(z).flat()), shape, {
			eye: {x: 150, y: 0, z: 0}, planes: [], smallest: 0, step: 3, turn: 0.03, texels: [], getMaps: () => 0, sparseFrom
		});

		return Array.from({length: counts[0]}, (_, i) => instances[i * 5]);
	};

	expect(pick(-1000)).toHaveLength(300);
	expect(pick(-20, 200)).toHaveLength(300);

	const [middle, far] = [pick(-400, 200), pick(-1000, 200)];

	expect(middle.length).toBeGreaterThan(170);
	expect(middle.length).toBeLessThan(230);
	expect(far.length).toBeGreaterThan(70);
	expect(far.length).toBeLessThan(130);
	// the farthest are there all the way
	far.forEach(plant => expect(middle).toContain(plant));
});

test('the shadow maps cover what lies ahead, whatever way the sun shines', () => {
	const camera = new THREE.PerspectiveCamera(50, 2, 0.1, 1000);
	const vertices = {near: [new THREE.Vector3()], far: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, y]) => new THREE.Vector3(x * 90, y * 45, -100))};
	const shadow = {camera: {left: -110, right: 110}, mapSize: {width: 1024}};
	const views = new ShadowViews();
	const sun = {position: new THREE.Vector3(300, 800, 200), target: {position: new THREE.Vector3()}};

	camera.updateMatrixWorld();
	views.update({mainFrustum: {}, frustums: [{vertices}], lights: [{shadow}]}, sun, camera);

	for (const corner of vertices.far) {
		expect(views.getMaps(corner.x, corner.y, corner.z, 0)).toBe(2);
	}

	expect(views.getMaps(0, 0, 400, 5)).toBe(0);
	expect(views.getMapsOfBox(new THREE.Box3(new THREE.Vector3(-5, 0, 395), new THREE.Vector3(5, 10, 405)))).toBe(0);
	// it reaches into the picture
	expect(views.getMapsOfBox(new THREE.Box3(new THREE.Vector3(-5, 0, -80), new THREE.Vector3(5, 10, 405)))).toBe(2);
	// not drawn yet: nobody knows
	views.update({mainFrustum: null, frustums: [], lights: [{shadow}]}, sun, camera);
	expect(views.getMaps(0, 0, 4000, 0)).toBe(2);
	views.update(null, sun, camera);
	expect(views.getMaps(0, 0, 0, 0)).toBe(0);
});

test('the buildings of a tile are told apart', () => {
	expect(getHousePieces({
		localIdBuffer: new Uint32Array([4, 4, 4, 9, 9, 9]),
		positionBuffer: new Float32Array([0, 2, 0, 0, 5, 0, 0, 3, 0, 0, 1, 0, 0, 41, 0, 0, 1, 0])
	} as any)).toEqual([{start: 0, count: 3, height: 3}, {start: 3, count: 3, height: 40}]);
});
