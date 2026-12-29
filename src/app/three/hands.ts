import * as THREE from 'three/webgpu';
import {atan, attribute, cos, float, length, materialRoughness, max, pow, uniform, uv, vec3, vec4} from 'three/tsl';
import SceneSystem from "~/app/systems/SceneSystem";
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem, {HandPart} from "~/app/systems/HandsSystem";
import createCasings from "~/app/three/casings";
import {toLinear} from "~/app/three/groundNodes";
import {MaterialScale} from "~/app/three/materialScale";
import {ownPicture} from "~/app/three/ownPicture";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/** The view of the hands is their own, as in the old engine (handProjection.ts). Degrees */
const Fov = 52;
const UprightFov = 62;

/** The fire at the muzzle, across, metres; and how much light it throws on the hands */
const FlashSize = 0.34;
const FlashLight = 1.6;

/** The hands are this far below the eyes, metres */
const HandsBelow = 0.4;
/** Seconds between two looks at whether a house stands in the sun, and how long the light takes to follow */
const ShadeInterval = 0.1;
const ShadeFade = 0.15;

/** A star of fire that faces the eyes: white in the middle, thin tongues of orange, then nothing. Another star for every shot */
export function createFlash(strength: any, turn: any): any {
	const place = uv().sub(0.5).mul(2);
	const away = length(place);
	const angle = atan(place.y, place.x).add(turn);
	// a few long thin tongues between many short ones
	const tongues = pow(cos(angle.mul(2.5)).abs(), float(14)).mul(0.62).add(pow(cos(angle.mul(4.5).add(turn.mul(3))).abs(), float(9)).mul(0.34)).add(0.2);
	const fire = pow(max(float(0), float(1).sub(away.div(tongues))), float(1.4));
	const core = pow(max(float(0), float(1).sub(away.div(0.42))), float(2));
	const material = new THREE.MeshBasicNodeMaterial({
		transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
	});

	material.colorNode = vec4(vec3(1, 0.5, 0.14).mul(fire.mul(4)).add(vec3(1, 0.86, 0.6).mul(core.mul(5))).mul(strength), 1);

	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(FlashSize, FlashSize), material);

	mesh.frustumCulled = false;
	mesh.renderOrder = 1;

	return mesh;
}

/** By how rough they are. The pictures come with the meshes (`ownPicture.ts`): another gun needs no new shader */
const materials: Map<number, any> = new Map();
const handColor = vec4(toLinear(ownPicture('picture', uv()).rgb.mul(attribute('color', 'vec3'))), 1);
const handRoughness = materialRoughness.mul(MaterialScale.hands.roughness).min(1);

function getHandMaterial(roughness: number): any {
	if (!materials.has(roughness)) {
		const material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness});

		material.colorNode = handColor;
		material.roughnessNode = handRoughness;
		materials.set(roughness, material);
	}

	return materials.get(roughness);
}

/** A piece of a hand or of what it holds, placed by its matrix */
export function createHandMesh({object, roughness}: HandPart): any {
	const {position, normal, uv: place, color, indices} = object.model;
	const geometry = new THREE.BufferGeometry();

	geometry.setIndex(new THREE.BufferAttribute(indices, 1));
	geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
	geometry.setAttribute('uv', new THREE.BufferAttribute(place, 2));
	geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));

	const picture = new THREE.Texture(object.picture);

	picture.flipY = false;
	picture.needsUpdate = true;

	const mesh = new THREE.Mesh(geometry, getHandMaterial(roughness));

	mesh.userData.picture = picture;
	mesh.matrixAutoUpdate = false;
	mesh.frustumCulled = false;

	return mesh;
}

/** The player's own hands: drawn last, in the space of the eyes, so that no wall is ever in front of them */
export default function createHands(context: ThreeContext): ThreePart {
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(Fov, 1, 0.02, 5);
	const sun = new THREE.DirectionalLight();
	const skyLight = new THREE.HemisphereLight();
	const meshes: Map<HandPart['object'], any> = new Map();
	const toEyes = new THREE.Quaternion();

	const strength = uniform(0);
	const turn = uniform(0);
	const flash = createFlash(strength, turn);
	const flashLight = new THREE.PointLight(0xffb060, 0, 3);
	const casings = createCasings();
	let shots = 0;
	/** How much of the sun is on the hands: they have a scene of their own, where no house throws a shadow */
	let sunShare = 1;
	let isLit = true;
	let sinceLook = Infinity;

	scene.add(sun, sun.target, skyLight, flash, flashLight, casings.mesh);

	const createMesh = (part: HandPart): any => {
		const mesh = createHandMesh(part);

		meshes.set(part.object, mesh);
		scene.add(mesh);

		return mesh;
	};

	return {
		update(deltaTime: number): void {
			const {hands, camera: {position}} = context.systemManager.getSystem(SceneSystem).objects;

			if (hands.length === 0) {
				sinceLook = Infinity;
				return;
			}

			const isFirstLook = sinceLook === Infinity;

			sinceLook += deltaTime;
			casings.update(Math.min(deltaTime, 0.05));

			if (sinceLook > ShadeInterval) {
				const {collision} = context.systemManager.getSystem(ControlsSystem);
				const toLight = context.sun.position.clone().sub(context.sun.target.position).normalize();

				sinceLook = 0;
				isLit = !context.sun.castShadow || collision.isLit({x: position.x, y: position.y - HandsBelow, z: position.z}, toLight);
			}

			sunShare = isFirstLook ? +isLit : THREE.MathUtils.lerp(+isLit, sunShare, Math.exp(-deltaTime / ShadeFade));
		},
		draw(): void {
			const {hands, camera: source} = context.systemManager.getSystem(SceneSystem).objects;

			for (const mesh of meshes.values()) {
				mesh.visible = false;
			}

			if (hands.length === 0 || context.mapShare === 1) {
				return;
			}

			let hasNew = false;

			for (const part of hands) {
				const {object, matrix} = part;

				// one new piece in a frame: each brings a picture of its own, and all of a gun and two hands at once are a hitch (#598)
				if (!object.model || hasNew && !meshes.has(object)) {
					continue;
				}

				hasNew ||= !meshes.has(object);

				const mesh = meshes.get(object) ?? createMesh(part);

				mesh.visible = true;
				mesh.matrix.fromArray(matrix.values);
				mesh.matrixWorldNeedsUpdate = true;
			}

			const fov = source.aspect < 1 ? UprightFov : Fov;

			if (camera.fov !== fov || camera.aspect !== source.aspect) {
				camera.fov = fov;
				camera.aspect = source.aspect;
				camera.updateProjectionMatrix();
			}

			// The same sun and sky as outside, turned into what the eyes see
			toEyes.copy(context.camera.quaternion).invert();
			sun.color.copy(context.sun.color);
			sun.intensity = context.sun.intensity * sunShare;
			sun.position.copy(context.sun.position).sub(context.sun.target.position).applyQuaternion(toEyes);
			skyLight.color.copy(context.skyLight.color);
			skyLight.groundColor.copy(context.skyLight.groundColor);
			skyLight.intensity = context.skyLight.intensity;
			skyLight.position.set(0, 1, 0).applyQuaternion(toEyes);

			const gun = context.systemManager.getSystem(HandsSystem);
			const fire = gun.flash;

			if (gun.shots !== shots) {
				shots = gun.shots;
				turn.value = Math.random() * Math.PI * 2;

				if (gun.port) {
					const [x, y, z] = Array.from(gun.port.values).slice(12, 15);
					casings.throwOne([x, y, z]);
				}
			}

			// too small to see instead of hidden: the first shot must not wait for its shader
			flash.scale.setScalar(fire ? 1 : 1e-4);
			strength.value = fire?.strength ?? 0;
			flashLight.intensity = strength.value * FlashLight;

			if (fire) {
				const [x, y, z] = Array.from(fire.matrix.values).slice(12, 15);
				flash.position.set(x, y, z);
				flashLight.position.set(x, y + 0.05, z + 0.05);
			}

			context.renderer.clearDepth();
			context.renderer.render(scene, camera);
		}
	};
}
