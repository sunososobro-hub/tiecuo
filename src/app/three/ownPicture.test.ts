jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
jest.mock('three/tsl', () => ({
	texture: (value: any): any => ({value, onObjectUpdate(this: any, update: any): any {
		return Object.assign(this, {update});
	}}),
	uniform: (value: any): any => ({value, onObjectUpdate(this: any, update: any): any {
		return Object.assign(this, {update});
	}})
}), {virtual: true});
import * as THREE from 'three/webgpu';
import {ownPicture, ownPictureSize} from "./ownPicture";

test('the shader is written for a picture as they all are: smooth, with smaller copies', () => {
	const real = new THREE.Texture();

	for (const isColor of [false, true]) {
		const {value} = ownPicture('picture', null, isColor);

		expect([value.minFilter, value.magFilter, value.type, value.format]).toEqual([real.minFilter, real.magFilter, real.type, real.format]);
		expect(value.colorSpace).toBe(isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace);
	}
});

test('every mesh shows its own', () => {
	const [node, size] = [ownPicture('picture', null), ownPictureSize('picture')] as any[];

	for (const width of [64, 512]) {
		const picture = {image: {width, height: 32}};

		expect(node.update({object: {userData: {picture}}})).toBe(picture);
		expect(size.update({object: {userData: {picture}}}).toArray()).toEqual([width, 32]);
	}
});
