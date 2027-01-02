import * as THREE from 'three/webgpu';
import TilePages, {Ground} from "~/app/three/TilePages";

// the build for WebGPU cannot be read by jest: only plain things of it are used here
jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});

const owner: Ground = {x: 0, z: 0, ring: 0, views: 3, distance: 0, isFlat: false, leastHeight: 0};
const add = (cover?: any): {scene: any; pages: TilePages; lot: any} => {
	const scene = new THREE.Scene();
	const pages = new TilePages(scene, {name: 'road', material: new THREE.MeshBasicMaterial(), cover, layout: {position: 3}, renderOrder: 3, getView: () => 1});

	return {scene, pages, lot: pages.add(3, {...owner}, {position: new Float32Array(9).fill(1)})};
};

test('a cover draws the same corners in the picture before the land, and goes with its page', () => {
	const cover = new THREE.MeshBasicMaterial();
	const {scene, pages, lot} = add(cover);
	const [road, twin] = scene.children as any[];

	expect([twin.geometry === road.geometry, twin.material === cover, twin.castShadow]).toEqual([true, true, false]);
	// the land is 1, the road after it
	expect(twin.renderOrder).toBeLessThan(1);
	expect(road.renderOrder).toBe(3);

	pages.setPivot(100, -50);
	expect(twin.matrixWorld.elements).toEqual(road.matrixWorld.elements);
	expect(road.matrixWorld.elements[12]).toBe(-100);

	pages.update();
	twin.onBeforeRender(null, null, {} as any, null, null, null);
	expect(twin.geometry.userData.parts.ranges).toEqual([0, 3]);

	pages.remove(lot);
	expect(scene.children).toEqual([]);
});

test('only of what lies near: farther off the land below is a few lines of pixels', () => {
	const {scene, pages} = add(new THREE.MeshBasicMaterial());
	const far = {...owner, x: 620, distance: 149};
	const [road, twin] = scene.children as any[];
	const drawn = (mesh: any): number[] => {
		pages.update();
		mesh.onBeforeRender(null, null, {});

		return mesh.geometry.userData.parts.ranges;
	};

	pages.add(3, far, {position: new Float32Array(9).fill(1)});
	expect([drawn(road), drawn(twin)]).toEqual([[0, 6], [0, 6]]);

	far.distance = 151;
	expect([drawn(road), drawn(twin)]).toEqual([[0, 6], [0, 3]]);

	// behind the camera, and only in a shadow map
	far.distance = 10;
	far.views = 2;
	expect([drawn(road), drawn(twin)]).toEqual([[0, 3], [0, 3]]);
});

test('without one there is one mesh', () => {
	expect(add().scene.children.length).toBe(1);
});
