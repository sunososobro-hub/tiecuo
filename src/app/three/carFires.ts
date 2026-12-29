import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import RideSystem from "~/app/systems/RideSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import StreetSystem, {CarView} from "~/app/systems/StreetSystem";
import {isPhone} from "~/app/three/engineChoice";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {chooseBurning, hashPlace} from "~/lib/game/carFires";
import {Tuning} from "~/lib/game/tuning";

// Cars left on the road burn after dark (#591): flames drawn by a shader, and real light from the nearest ones only

const Most = 32;
/** Per car: ahead of its middle, up from the road, width, height. Meters */
const Flames = [[1.3, 0.8, 1.1, 1.5], [0, 1.1, 1.6, 2.4], [-0.7, 0.9, 1.1, 1.7]];
/** Their number never changes: that would rebuild shaders */
const RealLights = 3;
const RealLightsOnPhone = 1;
const LightReach = 22;
const LightHeight = 2.2;
const ChooseEvery = 0.25;

export default function createCarFires(context: ThreeContext): ThreePart {
	const {positionGeometry, attribute, uv, vec3, vec4, float, uniform, sin, mix, mx_noise_float, cameraViewMatrix,
		cameraProjectionMatrix, modelWorldMatrix} = TSL;
	const strength = uniform(0);
	const time = uniform(0);
	/** x, y, z of the foot and a number of its own; width and height */
	const places = new THREE.InstancedBufferAttribute(new Float32Array(Most * Flames.length * 4), 4);
	const sizes = new THREE.InstancedBufferAttribute(new Float32Array(Most * Flames.length * 2), 2);
	const square = new THREE.PlaneGeometry(1, 1);
	const geometry = new THREE.InstancedBufferGeometry();

	square.translate(0, 0.5, 0);
	geometry.index = square.index;
	geometry.setAttribute('position', square.attributes.position);
	geometry.setAttribute('uv', square.attributes.uv);
	geometry.setAttribute('flame', places);
	geometry.setAttribute('size', sizes);
	geometry.instanceCount = 0;

	const material = new THREE.MeshBasicNodeMaterial();
	material.transparent = true;
	material.depthWrite = false;
	material.blending = THREE.AdditiveBlending;
	material.fog = false;

	const flame = attribute('flame', 'vec4');
	const size = attribute('size', 'vec2');
	// Stands upright and turns to the camera
	const foot = cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(flame.xyz, 1));
	const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0));
	material.vertexNode = cameraProjectionMatrix.mul(foot
		.add(vec4(positionGeometry.x.mul(size.x), 0, 0, 0))
		.add(up.mul(positionGeometry.y.mul(size.y))));

	// Noise that runs upwards eats the tongues out of a drop shape
	const noise = mx_noise_float(vec3(uv().x.mul(3), uv().y.mul(2.5).sub(time.mul(2.2)), flame.w.mul(17)))
		.add(mx_noise_float(vec3(uv().x.mul(7), uv().y.mul(6).sub(time.mul(4)), flame.w.mul(31))).mul(0.5));
	const across = uv().x.sub(0.5).abs().mul(2).add(noise.mul(uv().y).mul(0.6));
	const width = float(1).sub(uv().y).pow(0.6);
	const body = width.sub(across).mul(2.5).clamp(0, 1).mul(uv().y.mul(8).clamp(0, 1));
	const heat = body.mul(uv().y.oneMinus()).clamp(0, 1);
	material.colorNode = mix(vec3(1, 0.16, 0.02), vec3(1, 0.75, 0.25), heat).mul(2);
	material.opacityNode = body.mul(sin(time.mul(9).add(flame.w.mul(40))).mul(0.12).add(0.88)).mul(strength);

	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = 'carFires';
	// Moved in the shader, a bounding sphere would not know
	mesh.frustumCulled = false;
	mesh.visible = false;
	let isReady = false;
	context.warmup.prepare(mesh).then(() => {
		isReady = true;
		context.world.add(mesh);
	});

	// The air around the fire glows (#740): one soft round sheet for each tongue, turned to the camera
	const glow = new THREE.MeshBasicNodeMaterial();
	glow.transparent = true;
	glow.depthWrite = false;
	glow.blending = THREE.AdditiveBlending;
	glow.fog = false;
	glow.vertexNode = cameraProjectionMatrix.mul(foot.add(up.mul(size.y.mul(0.5)))
		.add(vec4(positionGeometry.x, positionGeometry.y.sub(0.5), 0, 0).mul(vec4(size.y.mul(3.2), size.y.mul(3.2), 0, 0))));
	glow.colorNode = vec3(1, 0.34, 0.08);
	glow.opacityNode = uv().sub(0.5).length().mul(2).oneMinus().max(0).pow(2.5).mul(0.11).mul(strength);

	const halo = new THREE.Mesh(geometry, glow);
	halo.name = 'carFireGlow';
	halo.frustumCulled = false;
	halo.visible = false;
	let isHaloReady = false;
	context.warmup.prepare(halo).then(() => {
		isHaloReady = true;
		context.world.add(halo);
	});

	const lights: any[] = [];

	for (let i = 0; i < (isPhone() ? RealLightsOnPhone : RealLights); i++) {
		const light = new THREE.PointLight(0xff7a22, 0, LightReach, 1.5);

		lights.push(light);
		context.world.add(light);
	}

	let burning: CarView[] = [];
	let sinceChoice = ChooseEvery;

	const choose = (): void => {
		const street = context.systemManager.getSystem(StreetSystem);
		const owned = new Set(context.systemManager.getSystem(RideSystem).owned.map(({vehicle}) => vehicle));
		const {x, z} = context.systemManager.getSystem(SceneSystem).objects.camera.position;
		const distance = (car: CarView): number => Math.hypot(car.x - x, car.z - z);

		// Only once nobody drives any more; the ones somebody has been in are left alone
		burning = street.isTraffic ? [] : chooseBurning(street.cars.filter(({car, isParked}) => !isParked && !owned.has(car)))
			.sort((a, b) => distance(a) - distance(b))
			.slice(0, Most);

		mesh.position.set(x, 0, z);
		halo.position.set(x, 0, z);
		let count = 0;

		for (const car of burning) {
			const seed = hashPlace(car.x, car.z);

			for (const [ahead, lift, wide, high] of Flames) {
				places.setXYZW(
					count, car.x + Math.sin(car.heading) * ahead * car.scale - x, car.y + lift * car.scale,
					car.z + Math.cos(car.heading) * ahead * car.scale - z, seed + count * 0.37 % 1
				);
				sizes.setXY(count++, wide * car.scale, high * car.scale);
			}
		}

		geometry.instanceCount = count;
		places.needsUpdate = true;
		sizes.needsUpdate = true;

		lights.forEach((light, i) => {
			const car = burning[i];

			light.userData.seed = car ? hashPlace(car.x, car.z) : null;

			if (car) {
				light.position.set(car.x, car.y + LightHeight * car.scale, car.z);
			}
		});
	};

	return {
		update(deltaTime: number): void {
			const up = -context.systemManager.getSystem(MapTimeSystem).sunDirection.y;
			const night = THREE.MathUtils.clamp(-up / 0.07, 0, 1) * (1 - context.mapShare);

			strength.value = night;
			time.value = (time.value + deltaTime) % 3600;
			sinceChoice += deltaTime;

			if (night > 0 && sinceChoice >= ChooseEvery) {
				sinceChoice = 0;
				choose();
			}

			mesh.visible = isReady && night > 0 && burning.length > 0;
			halo.visible = isHaloReady && night > 0 && burning.length > 0;

			for (const light of lights) {
				const {seed} = light.userData;
				const t = time.value + (seed ?? 0) * 20;
				const flicker = 0.8 + 0.12 * Math.sin(t * 11) + 0.08 * Math.sin(t * 27);

				light.intensity = typeof seed === 'number' ? night * flicker * Tuning.light.carFirePower : 0;
			}
		}
	};
}
