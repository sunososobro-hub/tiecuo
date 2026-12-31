import * as THREE from 'three/webgpu';
import {canMark, leaveMark, paintLandLast} from "~/app/three/seenOnce";

const engine = {isPhone: true};

// the build for WebGPU cannot be read by jest: only plain things of it are used here
jest.mock('three/webgpu', () => {
	const three = jest.requireActual('three');

	return {...three, MeshBasicNodeMaterial: three.MeshBasicMaterial};
}, {virtual: true});
jest.mock('~/app/three/engineChoice', () => ({isPhone: (): boolean => engine.isPhone}));

const createRenderer = (more: object = {}): any => ({
	backend: {isWebGPUBackend: true}, reversedDepthBuffer: true, hasFeature: (name: string) => name === 'depth32float-stencil8', ...more
});

beforeEach(() => {
	engine.isPhone = true;
	(global as any).location = {search: '?seenonce=1'};
});

test('only where the town is drawn straight to a screen that can hold marks', () => {
	expect(canMark(createRenderer())).toBe(true);
	expect(canMark(createRenderer({backend: {}}))).toBe(false);
	expect(canMark(createRenderer({hasFeature: () => false}))).toBe(false);
	expect(canMark(createRenderer({reversedDepthBuffer: false}))).toBe(false);

	(global as any).location.search = '';
	expect(canMark(createRenderer())).toBe(false);

	(global as any).location.search = '?seenonce=1';
	engine.isPhone = false;
	expect(canMark(createRenderer())).toBe(false);
});

test('depth of the land, then what lies on it, then the land where nothing does', () => {
	const land = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
	const road = new THREE.MeshStandardMaterial({depthWrite: false});

	land.renderOrder = 1;
	leaveMark(road);

	const position = {};
	const depth = paintLandLast(land, position);

	// the same corners, cut into the same parts
	expect(depth.geometry).toBe(land.geometry);
	expect(depth.material.positionNode).toBe(position);
	expect([depth.renderOrder, depth.material.colorWrite, depth.material.depthWrite]).toEqual([1, false, true]);

	// ground layers are drawn from 2 on; whoever comes after the land finds the depth as it was before
	expect(land.renderOrder).toBeGreaterThan(100);
	expect(land.material.depthWrite).toBe(false);
	expect(road.stencilZPass).toBe(THREE.ReplaceStencilOp);
	expect(road.stencilFunc).toBe(THREE.AlwaysStencilFunc);
	expect(land.material.stencilFunc).toBe(THREE.NotEqualStencilFunc);
	expect(land.material.stencilZPass).toBe(THREE.KeepStencilOp);
	expect(land.material.stencilRef).toBe(road.stencilRef);
	expect(road.stencilWrite && land.material.stencilWrite).toBe(true);
});
