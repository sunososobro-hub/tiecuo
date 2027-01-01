// 自己寫 particles：partmoor 的 particles 是 ShaderMaterial、粒子在主程式搬，WebGPU 畫不了
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import SceneSystem from "~/app/systems/SceneSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import {isPhone} from "~/app/three/engineChoice";
import {isIslandShown} from "~/lib/scenery/island";
import {applyMistAir} from "~/app/three/mistAir";
import {townMist} from "~/app/three/townMist";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/**
 * Fog with drifting puffs (#489). How thick is the player's setting `mist` (#693), heavy to begin with; an address with
 * `?mist=0` none, `?mist=1|2|3` light, medium or heavy, `?mist=4` thin distance haze only, goes before it. None takes the haze of the far away too (#694). `&puffs=0` without the puffs, `&puffs=2` twice as many. The first 100 m stay without haze (partmoor `outdoor`).
 * haze: per metre; count: puffs on a computer, a phone has half; alpha: of one puff at its middle
 */
export const MistLevels = [
	{haze: 1 / 900, count: 90, alpha: 0.10},
	{haze: 1 / 380, count: 170, alpha: 0.16},
	{haze: 1 / 170, count: 260, alpha: 0.22}
];
/** In the clouds of the island one sees so many meters, and the puffs are thicker than in any fog */
const CloudHaze = 1 / 45;
const CloudAlpha = 0.36;
/** The puffs live in a square this wide around the camera, and are found again at its other side. Metres */
const Box = 90;
/** Metres per second, x and z */
const Wind = [0.9, 0.35];
/** Above the ground, lowest and highest middle of a puff */
const Low = 0.3;
const High = 6;
/** Metres above the ground: the whole fog up to the first, none from the second on, or the map could not be seen from the air */
const FadeFrom = 120;
const FadeTo = 500;

export default function createMist(context: ThreeContext): ThreePart {
	const asked = new URLSearchParams(location.search);
	// none until the setting or the address is read
	let level: typeof MistLevels[number] = null;
	// The setting / URL, separate from the three levels with local puffs.
	let mode = 'weather';
	const times = asked.has('puffs') ? Math.max(0, Number(asked.get('puffs')) || 0) : 1;
	const countOf = (puffs: number): number => Math.round(puffs * times * (isPhone() ? 0.5 : 1));
	// room for the thickest: a thinner one draws the first of them
	const count = countOf(MistLevels[MistLevels.length - 1].count);
	const sky = context.sky as any;
	let mesh: any = null;
	let shown = false;
	const shift = TSL.uniform(new THREE.Vector2());
	const middle = TSL.uniform(new THREE.Vector3());
	const strength = TSL.uniform(0);

	if (count > 0) {
		const {attribute, uv, vec2, vec3, vec4, cameraViewMatrix, cameraProjectionMatrix, positionGeometry, mx_noise_float} = TSL;
		const square = new THREE.PlaneGeometry(1, 1);
		const geometry = new THREE.InstancedBufferGeometry();
		const seeds = new Float32Array(count * 4);

		for (let i = 0; i < seeds.length; i++) {
			// the same puffs every time, so that two pictures can be compared
			seeds[i] = Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1;
		}

		geometry.index = square.index;
		geometry.setAttribute('position', square.attributes.position);
		geometry.setAttribute('uv', square.attributes.uv);
		geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
		geometry.instanceCount = count;

		const material = new THREE.MeshBasicNodeMaterial();
		const seed = attribute('seed', 'vec4');
		const flat = seed.xy.mul(Box).add(shift).mod(Box).sub(Box / 2);
		const place = vec3(flat.x, seed.z.mul(High - Low).add(Low), flat.y).add(middle);
		const inView = cameraViewMatrix.mul(vec4(place, 1));
		// wider than high: banks of fog, not balls
		const size = seed.w.mul(6).add(6);
		const corner = positionGeometry.xy.mul(vec2(size, size.mul(0.5)));
		// none in one's face, and none where they would jump to the other side of the square
		const far = inView.z.negate().smoothstep(5, 16).mul(flat.length().smoothstep(Box * 0.32, Box * 0.48).oneMinus());
		const soft = uv().sub(0.5).length().mul(2).oneMinus().max(0).pow(1.5);
		const lumps = mx_noise_float(uv().mul(3).add(seed.xy.mul(17))).mul(0.6).add(0.8);

		material.vertexNode = cameraProjectionMatrix.mul(inView.add(vec4(corner, 0, 0)));
		// at night the sky is nearly black, and the puffs would be lost on the dark ground
		material.colorNode = sky.horizon.mul(1.05).max(vec3(0.09, 0.105, 0.14));
		material.opacityNode = soft.mul(lumps).mul(TSL.varying(far)).mul(strength).clamp(0, 1);
		material.transparent = true;
		material.depthWrite = false;
		// it is the air itself
		material.fog = false;

		mesh = new THREE.Mesh(geometry, material);
		mesh.name = 'mist';
		mesh.frustumCulled = false;
		mesh.renderOrder = 3;
		context.warmup.prepare(mesh).then(() => context.scene.add(mesh));
	}

	let time = 0;
	// the menu takes effect at once
	const choose = (value: string): void => {
		level = MistLevels[Number(value) - 1] ?? null;
		mode = value;
	};

	if (asked.has('mist')) {
		choose(asked.get('mist'));
	} else {
		// the scenery mode (#1031) opens clear, whatever is kept from the other games; chosen anew on the island it counts
		context.systemManager.getSystem(SettingsSystem).settings.onChange('mist', ({statusValue}) => choose(statusValue), !isIslandShown());
	}

	return {
		update(deltaTime: number): void {
			const {x, z} = context.systemManager.getSystem(SceneSystem).objects.camera.position;
			const ground = context.heights.isKnown(x, z) ? context.heights.getHeightAt(x, z) : 0;
			const above = context.camera.position.y - ground;
			const share = (1 - THREE.MathUtils.smoothstep(above, FadeFrom, FadeTo)) * (1 - context.mapShare);

			// light.ts sets the haze of the moment anew every frame, before the parts
			applyMistAir(sky, mode, level?.haze ?? null, share);

			// up the mountain of the island one walks through the clouds (#1194), unless no fog at all is wanted
			const thickest = MistLevels[MistLevels.length - 1];
			const cloud = mode === '0' ? 0 : townMist.share * share;

			if (cloud > 0) {
				sky.air.value = Math.max(sky.air.value, CloudHaze * cloud);
			}

			time += deltaTime;
			// in double precision: Mercator metres are too large for the graphics card
			shift.value.set(
				THREE.MathUtils.euclideanModulo(time * Wind[0] - x, Box),
				THREE.MathUtils.euclideanModulo(time * Wind[1] - z, Box)
			);
			middle.value.set(context.camera.position.x, ground, context.camera.position.z);
			strength.value = Math.max((level?.alpha ?? 0) * share, CloudAlpha * cloud);
			shown = level !== null && share > 0 || cloud > 0;

			if (mesh) {
				mesh.geometry.instanceCount = countOf(cloud > 0 ? thickest.count : level?.count ?? 0);
				mesh.visible = shown;
			}
		}
	};
}
