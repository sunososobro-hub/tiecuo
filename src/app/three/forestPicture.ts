import * as THREE from 'three/webgpu';
import {device, Limits} from "~/app/device";
import openPicture from "~/app/world/openPicture";

/** @param isColor sRGB, as opposed to the directions in a normal map */
export async function createPicture(file: Promise<ArrayBuffer>, isColor: boolean): Promise<any> {
	const image = await openPicture(new Blob([await file], {type: 'image/webp'}), {
		// The leaves have their color beyond their edge too, or they get a dark seam
		premultiplyAlpha: 'none',
		colorSpaceConversion: 'none'
	}, Limits[device].leafPicture);
	const picture = new THREE.Texture(image);

	picture.flipY = false;
	picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
	picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	picture.needsUpdate = true;

	return picture;
}
