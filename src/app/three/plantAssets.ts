import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import ForestParts from "~/app/three/forestParts";
import {device, Limits} from "~/app/device";
import openLibraryPicture from "~/app/world/libraryPicture";
import getBitmapTexture from "~/app/three/bitmapTexture";

const Folder = 'styles/modern/realistic/nature/';
/** partmoor writes the size of a picture into the shader: as large as that of the stones on banks, plants of yards need no shaders of their own (#1301) */
const GardenPicture = 1024;

/** Each picture is sent to the graphics card once, whoever draws with it: the trees of the map too (Plants.ts) */
async function getPicture(path: string, isColor: boolean, isDetail: boolean): Promise<any> {
	// repeated: rock on steep slopes goes on and on
	const size = path.endsWith('/garden_c.webp') ? Math.min(GardenPicture, Limits[device].leafPicture) : Limits[device].leafPicture;

	return getBitmapTexture(await openLibraryPicture(path, size, isDetail), isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace, true);
}

/**
 * Plants and stones from the model library for `createForestAround`.
 * @param getFile the file of a name such as `fern_clump_mid`, under `styles/modern/realistic/nature/`, without its ending
 * @param kinds leave it out for all of the wood
 * @param isDetail they have no bundled copy, and others can stand in for them
 */
export default async function loadPlantAssets(getFile: (name: string) => string, kinds?: string[], isDetail: boolean = false): Promise<any> {
	return ForestParts.loadForestPlants(THREE, async (name: string) => {
		const path = `${Folder}${getFile(name)}.glb`;
		const model = parseGLB(await ModelLibrary.loadRemote(path, isDetail));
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
				map: await getPicture(picture, true, isDetail),
				// Only the leaves near by have one
				normalMap: /\/forest(_trees)?_c\.webp$/.test(picture) ? await getPicture(picture.replace('_c.webp', '_n.webp'), false, isDetail) : null
			} : {}
		};

		return {scene: {traverse: (callback: (object: any) => void): void => callback(mesh)}};
	}, kinds);
}
