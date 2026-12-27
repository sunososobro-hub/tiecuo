import * as THREE from 'three/webgpu';
import {attribute, dFdx, dFdy, float, inverseSqrt, max, positionView, texture, uv, varying, vec3, vec4} from 'three/tsl';
import {toLinear} from "~/app/three/groundNodes";
import {Costume} from "~/app/world/people/Cast";
import {MaterialScale} from "~/app/three/materialScale";

const open = (picture: ImageBitmap): any => {
	const image = new THREE.Texture(picture);

	image.flipY = false;
	image.anisotropy = 8;
	image.needsUpdate = true;

	return image;
};

/**
 * Tilts a normal by a normal picture. By hand, since three's own starts from the normals of the resting body and not from those of the bent one.
 * `normal` in view space; the picture has green up
 */
function tilt(normal: any, tilted: any): any {
	const [right, down] = [dFdx(positionView).toVar(), dFdy(positionView).toVar()];
	const [uvRight, uvDown] = [dFdx(uv()).toVar(), dFdy(uv()).toVar()];
	const across = down.cross(normal).toVar();
	const along = normal.cross(right).toVar();
	const u = across.mul(uvRight.x).add(along.mul(uvDown.x)).toVar();
	const v = across.mul(uvRight.y).add(along.mul(uvDown.y)).toVar();
	const scale = inverseSqrt(max(max(u.dot(u), v.dot(v)), float(1e-20)));

	return u.mul(tilted.x.mul(scale)).sub(v.mul(tilted.y.mul(scale))).add(normal.mul(tilted.z)).normalize();
}

/** Colour, creases and shine of the people of #322. `normal`: of the bent body, in view space */
export default function dressPerson(material: any, {picture, relief, surface}: Costume, normal: any): void {
	const images = [picture, relief, surface].map(open);
	const [color, bumps, rough] = images.map(image => texture(image, uv()));

	// whoever throws the material away throws these away too
	material.userData.images = images;

	material.maskNode = color.a.greaterThan(0.4);
	material.colorNode = vec4(toLinear(color.rgb).mul(varying(attribute('color', 'vec3'))), 1);
	const {roughness, normal: strength} = MaterialScale.person;
	material.normalNode = tilt(normal, bumps.xyz.mul(2).sub(1).mul(vec3(strength, strength, 1)));
	material.roughnessNode = rough.g.mul(roughness).min(1);
	material.aoNode = rough.r;
	material.metalness = 0;
}
