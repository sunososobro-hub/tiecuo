import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import {createPicture} from "~/app/three/forestPicture";

const Folder = 'styles/modern/realistic/nature/';
// Named by its commit: the plants came into the library after the version the game is pinned to
const LibraryRef = '1ed66858f71694e881ef9989210de1e57863c208';

/** The plants of the wood from the model library. All share three pictures, which are fetched once and not with every plant */
export default async function loadPlants(): Promise<any> {
	const load = (path: string): Promise<ArrayBuffer> => ModelLibrary.loadRemote(Folder + path, LibraryRef);
	const [near, normal, far] = await Promise.all([
		createPicture(load('forest/tex/forest_c.webp'), true),
		createPicture(load('forest/tex/forest_n.webp'), false),
		createPicture(load('forest/tex/forest_far_c.webp'), true)
	]);

	return Partmoor.loadForestPlants(THREE, async (name: string) => {
		const model = parseGLB(await load(`${name.startsWith('silvergrass') ? '' : 'forest/'}${name}.glb`));
		const geometry = new THREE.BufferGeometry();
		const hasPicture = !!model.parts[0].imageURI;
		const color = new Float32Array(model.color.length / 3 * 4).fill(1);

		for (let i = 0; i < color.length / 4; i++) {
			color.set(model.color.subarray(i * 3, i * 3 + 3), i * 4);
		}

		geometry.setIndex(new THREE.BufferAttribute(model.indices, 1));
		geometry.setAttribute('position', new THREE.BufferAttribute(model.position, 3));
		geometry.setAttribute('normal', new THREE.BufferAttribute(model.normal, 3));
		geometry.setAttribute('uv', new THREE.BufferAttribute(model.uv, 2));
		geometry.setAttribute('uv1', new THREE.BufferAttribute(model.uv1, 2));
		geometry.setAttribute('color', new THREE.BufferAttribute(color, 4));

		const isFar = name.endsWith('_far');
		const mesh = {
			isMesh: true,
			geometry,
			material: hasPicture ? {map: isFar ? far : near, normalMap: isFar ? null : normal} : {}
		};

		return {scene: {traverse: (callback: (object: any) => void): void => callback(mesh)}};
	});
}
