import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import ForestParts from "~/app/three/forestParts";
import {device, Limits} from "~/app/device";
import openLibraryPicture from "~/app/world/libraryPicture";
import getBitmapTexture from "~/app/three/bitmapTexture";

const Folder = 'styles/modern/realistic/nature/';

/** Each picture is sent to the graphics card once, whoever draws with it: the trees of the map too (Plants.ts) */
async function getPicture(path: string, isColor: boolean): Promise<any> {
	const picture = getBitmapTexture(
		await openLibraryPicture(path, Limits[device].leafPicture), isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace
	);

	// rock on steep slopes goes on and on
	if (picture.wrapS !== THREE.RepeatWrapping) {
		picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
		picture.needsUpdate = true;
	}

	return picture;
}

/**
 * Plants and stones from the model library for `createForestAround`.
 * @param getFile the file of a name such as `fern_clump_mid`, under `styles/modern/realistic/nature/`, without its ending
 * @param kinds leave it out for all of the wood
 */
export default async function loadPlantAssets(getFile: (name: string) => string, kinds?: string[]): Promise<any> {
	return ForestParts.loadForestPlants(THREE, async (name: string) => {
		const path = `${Folder}${getFile(name)}.glb`;
		const model = parseGLB(await ModelLibrary.loadRemote(path));
		const geometry = new THREE.BufferGeometry();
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

		const {imageURI} = model.parts[0];
		const picture = imageURI && new URL(imageURI, `file:///${path}`).pathname.slice(1);
		const mesh = {
			isMesh: true,
			geometry,
			material: picture ? {
				map: await getPicture(picture, true),
				// Only the leaves near by have one
				normalMap: picture.endsWith('/forest_c.webp') ? await getPicture(picture.replace('_c.webp', '_n.webp'), false) : null
			} : {}
		};

		return {scene: {traverse: (callback: (object: any) => void): void => callback(mesh)}};
	}, kinds);
}
