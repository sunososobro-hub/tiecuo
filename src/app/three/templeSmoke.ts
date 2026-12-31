import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

// Thin threads of incense smoke (#1033), drawn by a shader as soft sheets that rise, sway and fade.
// 自己寫 香煙：partmoor `particles` 是 ShaderMaterial，這裡的 WebGPURenderer 畫不了

const Puffs = 40;
/** Seconds one puff lives, and how high it gets in the temple's meters */
const Life = 6;
const Rise = 3;

export interface Smoke {
	mesh: any;
	/** 0 to 1 */
	setStrength(value: number): void;
	update(time: number): void;
}

/** `places`: where the smoke comes from, meters of the parent. `scale`: map units per meter */
export default function createSmoke(places: number[][], scale: number): Smoke {
	const {positionGeometry, attribute, uv, vec3, vec4, float, uniform, sin, fract, cameraViewMatrix,
		cameraProjectionMatrix, modelWorldMatrix} = TSL;
	const strength = uniform(0);
	const time = uniform(0);
	const square = new THREE.PlaneGeometry(1, 1);
	const geometry = new THREE.InstancedBufferGeometry();
	const data = new Float32Array(places.length * Puffs * 4);

	places.forEach(([x, y, z], i) => {
		for (let j = 0; j < Puffs; j++) {
			data.set([x, y, z, j / Puffs + i * 0.37], (i * Puffs + j) * 4);
		}
	});
	geometry.index = square.index;
	geometry.setAttribute('position', square.attributes.position);
	geometry.setAttribute('uv', square.attributes.uv);
	geometry.setAttribute('puff', new THREE.InstancedBufferAttribute(data, 4));
	geometry.instanceCount = places.length * Puffs;

	const puff = attribute('puff', 'vec4');
	const age = fract(time.div(Life).add(puff.w));
	const sway = sin(age.mul(7).add(puff.w.mul(29))).mul(age).mul(0.25);
	const foot = vec3(puff.x.add(sway), puff.y.add(age.mul(Rise)), puff.z.add(sway.mul(0.5)));
	const size = age.mul(0.3).add(0.06).mul(scale);
	const material = new THREE.MeshBasicNodeMaterial();

	material.transparent = true;
	material.depthWrite = false;
	material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(foot, 1))
		.add(vec4(positionGeometry.x.mul(size), positionGeometry.y.mul(size).mul(1.6), 0, 0)));
	material.colorNode = vec3(0.78, 0.76, 0.73);
	material.opacityNode = uv().sub(0.5).length().mul(2).oneMinus().max(0)
		.mul(age.mul(8).clamp(0, 1)).mul(float(1).sub(age)).mul(0.16).mul(strength);

	const mesh = new THREE.Mesh(geometry, material);

	mesh.name = 'templeSmoke';
	// moved in the shader, a bounding sphere would not know
	mesh.frustumCulled = false;

	return {
		mesh,
		setStrength: (value: number): void => {
			strength.value = value;
			mesh.visible = value > 0;
		},
		update: (seconds: number): void => {
			time.value = seconds % 3600;
		}
	};
}
