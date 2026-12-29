import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {attribute, dFdx, dFdy, float, inverseSqrt, max, positionView, uv, varying, vec3, vec4} from 'three/tsl';
import {toLinear} from "~/app/three/groundNodes";
import {Costume} from "~/app/world/people/Cast";
import {MaterialScale} from "~/app/three/materialScale";
import {ownPicture} from "~/app/three/ownPicture";
import {isPhone} from "~/app/three/engineChoice";
import {Stuff} from "~/app/world/people/readPerson";
import '../../../partmoor/look/bodylight.js';

const open = (picture: ImageBitmap): any => {
	const image = new THREE.Texture(picture);

	image.flipY = false;
	image.anisotropy = 8;
	image.needsUpdate = true;

	return image;
};

/** Which way right and down in the picture run over the bent body, in view space; not of length 1 */
function alongPicture(normal: any): {u: any; v: any} {
	const [right, down] = [dFdx(positionView).toVar(), dFdy(positionView).toVar()];
	const [uvRight, uvDown] = [dFdx(uv()).toVar(), dFdy(uv()).toVar()];
	const across = down.cross(normal).toVar();
	const along = normal.cross(right).toVar();

	return {
		u: across.mul(uvRight.x).add(along.mul(uvDown.x)).toVar(),
		v: across.mul(uvRight.y).add(along.mul(uvDown.y)).toVar()
	};
}

/**
 * Tilts a normal by a normal picture. By hand, since three's own starts from the normals of the resting body and not from those of the bent one.
 * `normal` in view space; the picture has green up
 */
function tilt(normal: any, tilted: any): any {
	const {u, v} = alongPicture(normal);
	const scale = inverseSqrt(max(max(u.dot(u), v.dot(v)), float(1e-20)));

	return u.mul(tilted.x.mul(scale)).sub(v.mul(tilted.y.mul(scale))).add(normal.mul(tilted.z)).normalize();
}

/** What a mesh in these clothes brings along in `userData`, for `ownPicture` */
export function openCostume({picture, relief, surface}: Costume): Record<string, any> {
	return {picture: open(picture), relief: open(relief), surface: open(surface)};
}

/** The colours of the points with what each of them is made of beside them: one buffer, since WebGPU has room for eight */
export function withStuff(color: Float32Array, stuff?: Uint8Array): Float32Array {
	const count = color.length / 3;
	const out = new Float32Array(count * 4);

	for (let i = 0; i < count; i++) {
		out[i * 4] = color[i * 3];
		out[i * 4 + 1] = color[i * 3 + 1];
		out[i * 4 + 2] = color[i * 3 + 2];
		out[i * 4 + 3] = stuff?.[i] ?? 0;
	}

	return out;
}

/** Colour, creases and shine of the people of #322, whose pictures come with the mesh. `normal`: of the bent body, in view space */
export default function dressPerson(material: any, normal: any): void {
	const [color, bumps, rough] = ['picture', 'relief', 'surface'].map(name => ownPicture(name, uv()));

	const tone = varying(attribute('color', 'vec4'));

	material.maskNode = color.a.greaterThan(0.4);
	material.colorNode = vec4(toLinear(color.rgb).mul(tone.rgb), 1);
	const {roughness, normal: strength} = MaterialScale.person;
	material.normalNode = tilt(normal, bumps.xyz.mul(2).sub(1).mul(vec3(strength, strength, 1)));
	material.roughnessNode = rough.g.mul(roughness).min(1);
	material.aoNode = rough.r;
	material.metalness = 0;

	// phones keep the plain light, which is cheaper
	if (!isPhone()) {
		const is = (stuff: Stuff): any => tone.a.sub(stuff).abs().oneMinus().clamp();

		// the pictures of the hair have the strands from top to bottom
		Partmoor.addBodyLight(THREE, TSL, material, {
			skin: is(Stuff.skin), cloth: is(Stuff.cloth), hair: is(Stuff.hair),
			strand: alongPicture(normal).v.normalize(), strength: MaterialScale.person.light
		});
	}
}
