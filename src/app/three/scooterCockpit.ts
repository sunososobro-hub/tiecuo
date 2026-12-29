import * as THREE from 'three/webgpu';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import ControlsSystem from "~/app/systems/ControlsSystem";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import Menu from "~/app/menu/menuState";
import {createMesh, createPicture} from "~/app/three/cockpit";

// The front of the scooter and the rider's hands, seen through one's own eyes (#321): two library models, hung around the eyes

const Front = 'styles/modern/realistic/vehicles/moto_cockpit.glb';
const Hands = 'styles/modern/realistic/characters/hands_glove_ride.glb';
/** The hands of one of the dead (#794), in the same place */
const DeadHands = 'styles/modern/realistic/characters/hands_zombie_ride.glb';
/** What turns with the handlebar. Each turns about its own origin, on the steering axis */
const Steered = ['handlebar', 'hand_l', 'hand_r'];
/** The origin of all of those in the models, metres */
const Axis = new THREE.Vector3(0, 0.93, 0.5);
/** Where the eyes are in the models, metres: up, forward. Lower and farther back than a rider's really are, or the hands are under the picture */
const Eye = {up: 1.32, forward: -0.36};
/** A phone held sideways is very wide and shows less from top to bottom: the eyes a little lower, or the hands are cut off */
const WideAspect = 1.9;
const WideUp = 1.27;
/** An upright phone sees little to the sides: from farther back both hands are in it */
const UprightForward = -0.8;
/** How far the handlebar turns at full lock, radians */
const BarTurn = 0.3;
/** Share of the bike's lean that the rider's head, and so the picture, takes. 估 */
const HeadTilt = 0.3;
/** 估：how far the engine shakes the front, metres, and how fast, radians a second */
const Shake = 0.0016;
const ShakeSpeed = 75;

const isStill = window.matchMedia('(prefers-reduced-motion: reduce)');

/** How far the picture leans to the right, radians: only from the saddle */
export function getRiderTilt({ride, isThirdPerson}: ControlsSystem): number {
	return ride && ride.spec.lean > 0 && !isThirdPerson && !isStill.matches ? (ride.state.lean ?? 0) * HeadTilt : 0;
}

export default function createScooterCockpit(context: ThreeContext): ThreePart {
	const holder = new THREE.Group();
	const inside = new THREE.Group();
	const steered: any[] = [];
	let isAsked = false;
	let time = 0;
	// its own picture over the town's, as the car's inside has
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 6);
	const sun = new THREE.DirectionalLight();
	const skyLight = new THREE.HemisphereLight();

	holder.rotation.order = 'YXZ';
	holder.add(inside);
	holder.visible = false;
	scene.add(sun, sun.target, skyLight, holder);

	const load = async (file: string): Promise<void> => {
		const model = parseGLB(await ModelLibrary.loadRemote(file));

		const skins: Map<string, any> = new Map();

		for (const part of model.parts) {
			const mesh = await createMesh(model, part);

			// the skin of the dead is a file beside the model in the library, one for both hands
			if (!part.image && part.imageURI) {
				const path = new URL(part.imageURI, `file:///${file}`).pathname.slice(1);

				if (!skins.has(path)) {
					skins.set(path, await createPicture({bytes: new Uint8Array(await ModelLibrary.loadRemote(path)), type: 'image/jpeg'}, true));
				}

				mesh.material.map = skins.get(path);
			}

			if (!Steered.includes(part.node)) {
				inside.add(mesh);
				continue;
			}

			let pivot = steered.find(group => group.name === part.node);

			if (!pivot) {
				pivot = new THREE.Group();
				pivot.name = part.node;
				// parseGLB gives the points where they stand in the model: back to the node's own origin
				pivot.position.copy(Axis);
				steered.push(pivot);
				inside.add(pivot);
			}

			mesh.position.copy(pivot.position).negate();
			pivot.add(mesh);
		}
	};

	return {
		update(deltaTime: number): void {
			const controls = context.systemManager.getSystem(ControlsSystem);
			const {ride} = controls;

			holder.visible = Boolean(ride) && !controls.isThirdPerson && ride.spec.lean > 0;

			if (!holder.visible) {
				return;
			}

			if (!isAsked) {
				isAsked = true;
				[Front, Menu.mode === 'infect' ? DeadHands : Hands].forEach(file => load(file).catch(e => console.warn('No front for the scooter', e)));
			}

			const {state} = ride;
			const forward = context.camera.aspect < 1 ? UprightForward : Eye.forward;

			const up = context.camera.aspect > WideAspect ? WideUp : Eye.up;

			time += deltaTime || 0;
			holder.rotation.set(0, state.heading, getRiderTilt(controls));
			inside.position.set(0, -up, -forward);

			if (!isStill.matches && !ride.isStalled) {
				inside.position.y += Math.sin(time * ShakeSpeed) * Shake;
			}

			for (const pivot of steered) {
				// a turn to the right is positive steer and goes to -x
				pivot.rotation.y = -state.steer * BarTurn;
			}
		},

		draw(): void {
			if (!holder.visible || context.mapShare === 1) {
				return;
			}

			const source = context.camera;

			if (camera.fov !== source.fov || camera.aspect !== source.aspect) {
				camera.fov = source.fov;
				camera.aspect = source.aspect;
				camera.updateProjectionMatrix();
			}

			camera.quaternion.copy(source.quaternion);
			sun.color.copy(context.sun.color);
			sun.intensity = context.sun.intensity;
			sun.position.copy(context.sun.position).sub(context.sun.target.position);
			skyLight.color.copy(context.skyLight.color);
			skyLight.groundColor.copy(context.skyLight.groundColor);
			skyLight.intensity = context.skyLight.intensity;

			context.renderer.clearDepth();
			context.renderer.render(scene, camera);
		}
	};
}
