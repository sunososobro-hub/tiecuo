import * as THREE from 'three/webgpu';

const textures: Map<string, Map<ImageBitmap, any>> = new Map();

/**
 * The one texture of a picture that several things draw with, in one color space: two of them would be on the graphics card twice (#1082).
 * Once somebody wants it to go on and on beyond its edge it does for all
 */
export default function getBitmapTexture(picture: ImageBitmap, colorSpace: string = THREE.NoColorSpace, isRepeated: boolean = false): any {
	if (!textures.has(colorSpace)) {
		textures.set(colorSpace, new Map());
	}

	const made = textures.get(colorSpace);

	if (!made.has(picture)) {
		const texture = new THREE.Texture(picture);

		texture.flipY = false;
		texture.colorSpace = colorSpace;
		texture.needsUpdate = true;
		made.set(picture, texture);
	}

	const texture = made.get(picture);

	if (isRepeated && texture.wrapS !== THREE.RepeatWrapping) {
		texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
		texture.needsUpdate = true;
	}

	return texture;
}
