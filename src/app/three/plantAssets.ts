import '../../../partmoor/forest.js';
import * as THREE from 'three/webgpu';
import {loadPlantFile} from "~/app/objects/Plants";
import parseGLB from "~/app/objects/models/parseGLB";
import plants from "~/app/objects/models/plantList";
import {isPhone} from "~/app/three/engineChoice";

const Suffixes = ['', '_mid', '_far'];
const pictures: Map<string, Promise<any>> = new Map();

/** Each picture goes to the graphics card once, whoever draws with it */
function getPicture(path: string): Promise<any> {
	if (!pictures.has(path)) {
		pictures.set(path, loadPlantFile(path).then(async bytes => {
			const blob = new Blob([bytes], {type: 'image/webp'});
			const image = await createImageBitmap(blob, {premultiplyAlpha: 'none'});
			const texture = new THREE.Texture(isPhone() ? await createImageBitmap(blob, {
				premultiplyAlpha: 'none', resizeWidth: image.width / 2, resizeHeight: image.height / 2, resizeQuality: 'high'
			}) : image);

			texture.flipY = false;
			texture.colorSpace = THREE.SRGBColorSpace;
			texture.needsUpdate = true;

			return texture;
		}));
	}

	return pictures.get(path);
}

/**
 * Plants for `createForestAround` of partmoor, from the library.
 * @param kinds for each name its files under `plantList.root`: near, middle, far
 */
export default async function loadPlantAssets(kinds: Record<string, string[]>): Promise<any> {
	const load = async (name: string): Promise<any> => {
		const level = Math.max(0, Suffixes.indexOf(name.slice(-4)));
		const kind = level ? name.slice(0, -4) : name;
		const path = `${plants.root}${kinds[kind][level]}.glb`;
		const {position, normal, uv, uv1, color, indices, parts} = parseGLB(await loadPlantFile(path));
		const geometry = new THREE.BufferGeometry();

		for (const [key, array, size] of <[string, Float32Array, number][]>[
			['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['uv1', uv1, 2], ['color', color, 3]
		]) {
			geometry.setAttribute(key, new THREE.BufferAttribute(array, size));
		}

		geometry.setIndex(new THREE.BufferAttribute(indices, 1));

		const {imageURI} = parts[0];
		const map = imageURI ? await getPicture(new URL(imageURI, `file:///${path}`).pathname.slice(1)) : null;

		// what GLTFLoader would give
		return {scene: {traverse: (visit: (mesh: any) => void) => visit({isMesh: true, geometry, material: {map}})}};
	};

	return Partmoor.loadForestPlants(THREE, load, Object.keys(kinds));
}
