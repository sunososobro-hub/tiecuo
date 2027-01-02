import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

// Flames, the glow of a lantern in the sky, a thread of light (#1194): soft squares that face the camera, all in one draw.
// 自己寫 光點：跟 templeSmoke.ts 同一個原因，partmoor `particles` 是 ShaderMaterial

/** So many at once; what is beyond that is left out */
const Most = 420;

/** x, y, z, size in meters, red, green, blue and how strong, 0 to 1 */
export type Glow = [x: number, y: number, z: number, size: number, r: number, g: number, b: number, strength: number];

export interface Glows {
	mesh: any;
	/** Anew for each picture, as many as burn */
	set(glows: Glow[]): void;
	update(time: number): void;
}

/** In meters of the parent. `scale`: map units in one */
export default function createGlows(scale: number): Glows {
	const {attribute, cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, positionGeometry, sin, uniform, uv, varying, vec4} = TSL;
	const square = new THREE.PlaneGeometry(1, 1);
	const geometry = new THREE.InstancedBufferGeometry();
	const [place, color] = [0, 1].map(() => new THREE.InstancedBufferAttribute(new Float32Array(Most * 4), 4));
	const time = uniform(0);

	geometry.index = square.index;
	geometry.setAttribute('position', square.attributes.position);
	geometry.setAttribute('uv', square.attributes.uv);
	geometry.setAttribute('place', place);
	geometry.setAttribute('tint', color);
	geometry.instanceCount = 0;

	const at = attribute('place', 'vec4');
	const tint = varying(attribute('tint', 'vec4'));
	const away = uv().sub(0.5).length().mul(2).oneMinus().max(0);
	// each flame has a beat of its own; a large glow stands still
	const beat = sin(time.mul(7).add(at.x.mul(31)).add(at.z.mul(17))).mul(0.08).mul(at.w.lessThan(3).select(1, 0)).add(0.94);
	const material = new THREE.MeshBasicNodeMaterial();

	material.transparent = true;
	material.depthWrite = false;
	material.blending = THREE.AdditiveBlending;
	// the air would add its own color over the whole square
	material.fog = false;
	material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(at.xyz, 1))
		.add(vec4(positionGeometry.xy.mul(at.w).mul(scale), 0, 0)));
	material.colorNode = tint.rgb.mul(1.6);
	material.opacityNode = away.pow(2.6).add(away.step(0.8).mul(0.5)).mul(tint.a).mul(varying(beat)).min(1);

	const mesh = new THREE.Mesh(geometry, material);

	mesh.name = 'playGlows';
	// moved in the shader, a bounding sphere would not know
	mesh.frustumCulled = false;
	mesh.visible = false;

	return {
		mesh,
		set(glows): void {
			const shown = glows.slice(0, Most);

			shown.forEach(([x, y, z, size, r, g, b, strength], i) => {
				place.array.set([x, y, z, size], i * 4);
				color.array.set([r, g, b, strength], i * 4);
			});
			geometry.instanceCount = shown.length;
			mesh.visible = shown.length > 0;
			place.needsUpdate = color.needsUpdate = mesh.visible;
		},
		update(seconds): void {
			time.value = seconds % 3600;
		}
	};
}
