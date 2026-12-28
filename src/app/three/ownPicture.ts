import * as THREE from 'three/webgpu';
import {texture, uniform} from 'three/tsl';
import {tellApart} from "~/app/three/drawAlike";

/** Of a picture before a mesh has said which: the shader is written once, and these are part of its text */
const blanks: Map<string, any> = new Map();

function getBlank(colorSpace: string): any {
	if (!blanks.has(colorSpace)) {
		const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

		blank.colorSpace = colorSpace;
		// as pictures have them. Nearest, which is what a DataTexture starts with, makes a shader that reads single pixels and never the smaller
		// copies: leaves and cloth farther off turn into specks
		blank.minFilter = THREE.LinearMipmapLinearFilter;
		blank.magFilter = THREE.LinearFilter;
		blank.needsUpdate = true;
		blanks.set(colorSpace, blank);
	}

	return blanks.get(colorSpace);
}

/**
 * A picture that every mesh brings along itself, in `mesh.userData[name]`. Meshes that differ in nothing but their pictures share one material
 * this way, and so one shader: with a material each, three.js writes the same text again for every one of them, 60 to 300 ms on a slow phone (#598)
 * @param isColor its colours are sRGB for the graphics card
 */
export function ownPicture(name: string, place: any, isColor: boolean = false): any {
	tellApart(name);

	const node = texture(getBlank(isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace), place);

	// two of them start with the same blank and are still two
	node.mergeable = false;

	return node.onObjectUpdate(({object}: any) => object.userData[name]);
}

/** How many pixels it has across and down */
export function ownPictureSize(name: string): any {
	const size = new THREE.Vector2();

	return uniform(new THREE.Vector2(1, 1)).onObjectUpdate(({object}: any) => {
		const {image} = object.userData[name];

		return size.set(image.width, image.height);
	});
}
