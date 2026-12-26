import * as THREE from 'three/webgpu';
import {attribute, texture, uv, vec4} from 'three/tsl';
import SceneSystem from "~/app/systems/SceneSystem";
import {HandPart} from "~/app/systems/HandsSystem";
import {toLinear} from "~/app/three/groundNodes";
import type {ThreeContext, ThreePart} from "~/app/three/parts";

/** The view of the hands is their own, as in the old engine (handProjection.ts). Degrees */
const Fov = 52;
const UprightFov = 62;

/** The player's own hands: drawn last, in the space of the eyes, so that no wall is ever in front of them */
export default function createHands(context: ThreeContext): ThreePart {
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(Fov, 1, 0.02, 5);
	const sun = new THREE.DirectionalLight();
	const skyLight = new THREE.HemisphereLight();
	const meshes: Map<HandPart['object'], any> = new Map();
	const toEyes = new THREE.Quaternion();

	scene.add(sun, sun.target, skyLight);

	const createMesh = (object: HandPart['object']): any => {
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

		const material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness: 0.8});

		material.colorNode = vec4(toLinear(texture(picture, uv()).rgb.mul(attribute('color', 'vec3'))), 1);

		const mesh = new THREE.Mesh(geometry, material);

		mesh.matrixAutoUpdate = false;
		mesh.frustumCulled = false;
		meshes.set(object, mesh);
		scene.add(mesh);

		return mesh;
	};

	return {
		draw(): void {
			const {hands, camera: source} = context.systemManager.getSystem(SceneSystem).objects;

			for (const mesh of meshes.values()) {
				mesh.visible = false;
			}

			if (hands.length === 0 || context.mapShare === 1) {
				return;
			}

			for (const {object, matrix} of hands) {
				if (!object.model) {
					continue;
				}

				const mesh = meshes.get(object) ?? createMesh(object);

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
			sun.intensity = context.sun.intensity;
			sun.position.copy(context.sun.position).sub(context.sun.target.position).applyQuaternion(toEyes);
			skyLight.color.copy(context.skyLight.color);
			skyLight.groundColor.copy(context.skyLight.groundColor);
			skyLight.intensity = context.skyLight.intensity;
			skyLight.position.set(0, 1, 0).applyQuaternion(toEyes);

			context.renderer.clearDepth();
			context.renderer.render(scene, camera);
		}
	};
}
