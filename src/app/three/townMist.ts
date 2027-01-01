import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type {ThreeContext} from "~/app/three/parts";

// The clouds around the mountain of the island (#1194): a band of them seen from everywhere, and the mist of whoever climbs through it.
// 自己寫 particles：跟 mist.ts 同一個原因，而且這一圈雲的位置是固定的

/** How far the camera is into the clouds, 0 to 1. mist.ts makes the air and the puffs around it as thick as its thickest by that much */
export const townMist = {share: 0};

/** Meters from the camera: none in one's face, and none at the far end of the island */
const Near = [8, 45];
const Far = [1500, 2300];
/** Of its width */
const Flat = 0.55;

/** `clouds`: x, y, z, half its width, how thick; `scale`: map units in a meter */
export function buildClouds({sky}: ThreeContext, clouds: number[][], scale: number): any {
	const {attribute, cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, mx_noise_float, positionGeometry, smoothstep, uv, varying, vec2, vec3, vec4} = TSL;
	const square = new THREE.PlaneGeometry(2, 2);
	const geometry = new THREE.InstancedBufferGeometry();

	geometry.index = square.index;
	geometry.setAttribute('position', square.attributes.position);
	geometry.setAttribute('uv', square.attributes.uv);
	geometry.setAttribute('cloud', new THREE.InstancedBufferAttribute(new Float32Array(clouds.flatMap(([x, y, z, size]) => [x, y, z, size])), 4));
	geometry.setAttribute('thick', new THREE.InstancedBufferAttribute(new Float32Array(clouds.map(cloud => cloud[4])), 1));
	geometry.instanceCount = clouds.length;

	const cloud = attribute('cloud', 'vec4');
	const inView = cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(cloud.xyz, 1));
	const away = inView.z.negate();
	const shown = smoothstep(Near[0], Near[1], away).mul(smoothstep(Far[0], Far[1], away).oneMinus()).mul(attribute('thick', 'float'));
	const soft = uv().sub(0.5).length().mul(2).oneMinus().max(0).pow(1.3);
	const lumps = mx_noise_float(vec3(uv().mul(vec2(3.2, 2)), cloud.x.mul(0.37))).mul(0.7).add(0.75).clamp(0, 1);
	const material = new THREE.MeshBasicNodeMaterial();

	material.vertexNode = cameraProjectionMatrix.mul(inView.add(vec4(positionGeometry.xy.mul(vec2(1, Flat)).mul(cloud.w).mul(scale), 0, 0)));
	material.colorNode = (sky as any).horizon.mul(1.05).max(vec3(0.09, 0.105, 0.14));
	material.opacityNode = soft.mul(lumps).mul(varying(shown));
	material.transparent = true;
	material.depthWrite = false;
	// it is the air itself
	material.fog = false;

	const mesh = new THREE.Mesh(geometry, material);

	// moved in the shader, a bounding sphere would not know
	mesh.frustumCulled = false;
	mesh.renderOrder = 3;
	return mesh;
}
