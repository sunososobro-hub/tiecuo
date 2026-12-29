jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
import * as THREE from 'three/webgpu';
import {allowAlike, getLayout, installDrawAlike, tellApart} from "./drawAlike";

const make = (isWebGPUBackend: boolean = true): any => {
	const asked: any[] = [], drawn: any[] = [];
	const known = new Map();
	// three.js always has one, mostly without planes
	const clipping = {};
	const nodes = {nodeFrame: {renderId: 1}};
	const get = (object: any): any => {
		if (!known.has(object)) {
			known.set(object, {
				pipeline: 'pipeline', getNodeBuilderState: () => 'state', getBindings: () => `numbers of ${object.name}`,
				getAttributes(this: any): any {
					return this.geometry.attributes;
				}
			});
		}

		return known.get(object);
	};
	const renderer = {
		backend: {isWebGPUBackend, draw: (one: any): any => drawn.push([one.object.name, one.getBindings(), one.pipeline, one.getAttributes()])},
		_objects: {get}, _nodes: nodes, _pipelines: {isReady: (one: any): boolean => !one.isLate}, _geometries: {updateForRender: jest.fn()},
		_currentRenderContext: {}, _currentSourceMaterial: null as any, _currentRenderBundle: null as any, info: {},
		_renderObjectDirect: (object: any): any => asked.push(object.name)
	};
	const isInstalled = installDrawAlike(renderer);
	const draw = (object: any, passId: string = null): void =>
		(renderer._renderObjectDirect as any)(object, object.material, null, {}, 'lights', null, clipping, passId);

	return {renderer, asked, drawn, nodes, draw, get, isInstalled};
};
const material = new THREE.MeshBasicMaterial();
const mesh = (name: string, size: number = 3): any => {
	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(size * 3), size));

	const made = new THREE.Mesh(geometry, material);

	made.name = name;
	allowAlike(made);

	return made;
};

test('the first is drawn by three.js, those like it with its numbers and their own vertices', () => {
	const {asked, drawn, draw, nodes} = make();
	const [a, b] = [mesh('a'), mesh('b')];

	draw(a);
	draw(b);
	expect(asked).toEqual(['a']);
	expect(drawn).toEqual([['b', 'numbers of a', 'pipeline', b.geometry.attributes]]);

	// the next picture starts anew
	nodes.nodeFrame.renderId = 2;
	draw(b);
	expect(asked).toEqual(['a', 'b']);
});

test('whatever differs is asked about', () => {
	const {asked, drawn, draw} = make();
	const [moved, shaded, other, plain, painted] = ['moved', 'shaded', 'other', 'plain', 'painted'].map(name => mesh(name));

	tellApart('surface');
	moved.position.x = 1;
	moved.updateMatrixWorld();
	shaded.receiveShadow = true;
	other.material = new THREE.MeshBasicMaterial();
	plain.userData.isAlike = false;
	painted.userData.surface = new THREE.Texture();

	draw(mesh('a'));
	[moved, shaded, other, plain, painted, mesh('narrow', 2)].forEach(one => draw(one));
	draw(mesh('back'), 'backSide');
	expect(asked).toEqual(['a', 'moved', 'shaded', 'other', 'plain', 'painted', 'narrow', 'back']);
	expect(drawn).toEqual([]);
});

test('nobody follows one whose shader is not there yet', () => {
	const {asked, draw, get} = make();
	const late = mesh('late');

	get(late).isLate = true;
	[late, mesh('b'), mesh('c')].forEach(one => draw(one));
	expect(asked).toEqual(['late', 'b']);
});

test('is left alone on WebGL2', () => {
	expect(make().isInstalled).toBe(true);
	expect(make(false).isInstalled).toBe(false);
});

test('the layout tells apart what the pipeline does', () => {
	const bytes = new THREE.BufferGeometry();

	bytes.setAttribute('position', new THREE.BufferAttribute(new Uint8Array(9), 3, true));
	expect(getLayout(mesh('a').geometry)).toBe(getLayout(mesh('b').geometry));
	expect(getLayout(bytes)).not.toBe(getLayout(mesh('a').geometry));
});
