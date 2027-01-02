import * as THREE from 'three/webgpu';
import {cameraViewMatrix, mix, normalView, positionGeometry, positionViewDirection, reflect, smoothstep, vec3, vec4} from 'three/tsl';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import ControlsSystem from "~/app/systems/ControlsSystem";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB from "~/app/objects/models/parseGLB";
import Menu from "~/app/menu/menuState";
import {isPhone} from "~/app/three/engineChoice";
import {createMesh, createPicture, KnownPictures} from "~/app/three/cockpit";
import RideSystem from "~/app/systems/RideSystem";
import {takeParts} from "~/app/world/street/motorcycleModel";
import {getBarTurn, getHorizon} from "~/app/vehicles/driveFeel";
import {getSpeedDigits} from "~/app/vehicles/dials";
import {MotoPaints} from "~/lib/game/traffic";
import {applyCockpitSockets, BikeCockpit} from "~/app/vehicles/cockpitMounts";

// The front of the motorcycle or the scooter and the rider's hands, seen through one's own eyes (#321): two library models, hung around the eyes.
// The library has one front for both: it is the motorcycle's (#1335). Where the eyes are in it and what it steers about is in the model (cockpitMounts.ts, #1467)

const Front = 'styles/modern/realistic/vehicles/moto_cockpit.glb';
/** Its name in modelSlots.json */
const Slot = 'cockpitScooter';
const Hands = 'styles/modern/realistic/characters/hands_glove_ride.glb';
/** The hands of one of the dead (#794), in the same place */
const DeadHands = 'styles/modern/realistic/characters/hands_zombie_ride.glb';
/** What turns with the handlebar, about the steering axis */
const Steered = ['handlebar', 'hand_l', 'hand_r'];
/** The bar of the revs: how long it is in the file is its share of the whole scale */
const Tach = 'tach_bar';
/** The speed: one picture with 0 to 9 and an empty place side by side */
const Digits = ['digit_100', 'digit_10', 'digit_1'];
const Cells = 11;
const Blank = 10;
/** 估：the glass of the mirrors looks at the road close behind: turned up by this much the horizon is in it. And it is round: so much more for each metre above its middle */
const Mirror = {up: 0.22, round: 0.22 / 0.034};
/** A phone held sideways is very wide and shows less from top to bottom: the eyes a little lower, or the hands are cut off */
const WideAspect = 1.9;
const WideDown = 0.05;
/** An upright phone sees little to the sides: from farther back both hands are in it */
const UprightBack = 0.44;
/** How far the handlebar of the scooter turns at full lock, radians */
const BarTurn = 0.3;
/** 估：how far the engine shakes the front, metres, and how fast, radians a second */
const Shake = 0.0016;
const ShakeSpeed = 75;

/** Frames until it is shown as it is */
const MostTries = 900;

const isStill = window.matchMedia('(prefers-reduced-motion: reduce)');

/** How far the picture leans to the right, radians */
export function getRiderTilt({ride, isThirdPerson}: ControlsSystem): number {
	return ride && !isStill.matches ? getHorizon(ride.spec, ride.state.lean ?? 0, isThirdPerson) : 0;
}

/**
 * What is behind, without drawing it again: the sky, the dark line of the land, the road, in the colors they have right now
 * @param position the corners of the glass
 */
function createMirror({sky}: ThreeContext, position: Float32Array): any {
	const heights = position.filter((_, i) => i % 3 === 1);
	const middle = (Math.min(...heights) + Math.max(...heights)) / 2;
	const material = new THREE.MeshBasicNodeMaterial({side: THREE.DoubleSide});
	const back = vec4(reflect(positionViewDirection.negate(), normalView), 0).mul(cameraViewMatrix).y;
	const height = back.add(Mirror.up).add(positionGeometry.y.sub(middle).mul(Mirror.round)).toVar();
	const above = mix(sky.horizon, sky.zenith, height.max(0).sqrt());
	const land = sky.horizon.mul(vec3(0.07, 0.09, 0.05));
	// the road is lighter far off, where it is seen flat
	const road = sky.ground.mul(vec3(0.4, 0.42, 0.45)).mul(mix(0.55, 1, smoothstep(-0.3, 0, height)));

	material.colorNode = mix(road, mix(land, above, smoothstep(0.045, 0.065, height)), smoothstep(-0.012, 0.004, height)).mul(0.7);

	return material;
}

export default function createScooterCockpit(context: ThreeContext): ThreePart {
	const holder = new THREE.Group();
	const inside = new THREE.Group();
	const bar = new THREE.Group();
	const steering = new THREE.Vector3(0, 1, 0);
	const dials: Map<string, any> = new Map();
	const painted: {look: any; own: any}[] = [];
	let paint = -1;
	let state: 'nothing' | 'asked' | 'loaded' | 'ready' = 'nothing';
	let tries = 0;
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

	/** Everything is there before any of it is seen: one piece after the other came up in the air (#1335) */
	const load = async (): Promise<void> => {
		const files = [Front, Menu.mode === 'infect' ? DeadHands : Hands];
		const models = await Promise.all(files.map(async file => parseGLB(await ModelLibrary.loadRemote(file))));

		applyCockpitSockets(BikeCockpit, {...models[0].sockets, ...ModelLibrary.getSockets(Slot)});

		const {at, axis} = BikeCockpit.steering;

		bar.position.set(...at);
		steering.set(...axis);
		inside.add(bar);

		for (const [i, model] of models.entries()) {
			const known: KnownPictures = new Map();
			const skins: Map<string, any> = new Map();

			for (const part of model.parts) {
				const isSteered = Steered.includes(part.node);
				const isDial = part.node === Tach || Digits.includes(part.node);
				const pivot = (isSteered ? at : isDial ? part.pivot : [0, 0, 0]) as [number, number, number];
				const own = takeParts(model, [part], pivot);
				const mesh = await createMesh(own, own.parts[0], known);

				// the skin of the dead is a file beside the model in the library, one for both hands
				if (!part.image && part.imageURI) {
					const path = new URL(part.imageURI, `file:///${files[i]}`).pathname.slice(1);

					if (!skins.has(path)) {
						skins.set(path, await createPicture({bytes: new Uint8Array(await ModelLibrary.loadRemote(path)), type: 'image/jpeg'}, true));
					}

					mesh.material.map = skins.get(path);
				}

				if (part.name === 'mirror') {
					mesh.material = createMirror(context, own.position);
				} else if (part.name === 'paint') {
					painted.push({look: mesh.material, own: new THREE.Color(...part.material.color.slice(0, 3))});
				}

				if (isDial) {
					mesh.position.set(...pivot);
					mesh.userData.length = part.stretch[0];
					dials.set(part.node, mesh);
				}

				if (Digits.includes(part.node)) {
					// they shine, or nobody could read them at night
					mesh.material.emissiveMap = mesh.material.map;
					mesh.material.emissive = new THREE.Color(1, 1, 1);
					mesh.userData.cell = part.node === Digits[2] ? 0 : Blank;
				}

				(isSteered ? bar : inside).add(mesh);
			}
		}

		state = 'loaded';
	};

	/**
	 * Draws it into the pixel in the corner, as it will be drawn: each frame another shader gets ready. What has none yet is left out
	 * (partmoor's `keepshaders`), so the draws are counted. 自己寫：`warmup` 編的是城鎮那張畫面用的；這裡直接畫到螢幕，
	 * 用 `compileAsync` 先編，WebGPU 上有貼圖的零件會變成亮白
	 */
	const isComplete = (): boolean => {
		const {renderer} = context;
		const {render} = renderer.info;
		const [before, test, {visible}] = [render.drawCalls, renderer.getScissorTest(), holder];
		const area = renderer.getScissor(new THREE.Vector4());
		let wanted = 0;

		holder.traverse(({isMesh, material}: any) => {
			// what one sees through is drawn twice, its back first
			wanted += isMesh ? material.transparent && material.side === THREE.DoubleSide && !material.forceSinglePass ? 2 : 1 : 0;
		});

		holder.visible = true;
		renderer.setScissor(0, 0, 1, 1);
		renderer.setScissorTest(true);

		try {
			renderer.render(scene, camera);
		} finally {
			renderer.setScissor(area);
			renderer.setScissorTest(test);
			holder.visible = visible;
		}

		return render.drawCalls - before >= wanted || ++tries > MostTries;
	};

	const showSpeed = (speed: number): void => {
		getSpeedDigits(speed).forEach((cell, i) => {
			const mesh = dials.get(Digits[i]);

			if (mesh && mesh.userData.cell !== cell) {
				const places = mesh.geometry.attributes.uv;

				for (let k = 0; k < places.count; k++) {
					places.setX(k, places.getX(k) + (cell - mesh.userData.cell) / Cells);
				}

				places.needsUpdate = true;
				mesh.userData.cell = cell;
			}
		});
	};

	return {
		update(deltaTime: number): void {
			const controls = context.systemManager.getSystem(ControlsSystem);
			const {ride} = controls;

			const isRiding = Boolean(ride) && ride.spec.lean > 0;

			holder.visible = isRiding && !controls.isThirdPerson;

			// ready for when one looks through the rider's eyes. A phone has no memory to spare for what may never be seen
			if (state === 'nothing' && isRiding && (holder.visible || !isPhone())) {
				state = 'asked';
				load().catch(e => console.warn('No front for the scooter', e));
			}

			if (!holder.visible) {
				return;
			}

			const {driven, revs} = context.systemManager.getSystem(RideSystem);
			const isMoto = driven?.vehicle.type === 'moto';
			const wanted = isMoto ? driven.vehicle.kind % MotoPaints.length : 0;
			const {state: pose} = ride;

			if (paint !== wanted && painted.length > 0) {
				paint = wanted;
				painted.forEach(({look, own}) => {
					const {r, g, b} = new THREE.Color(MotoPaints[wanted]);

					// its own color is in the corners, with the shade
					look.color.setRGB(r / own.r, g / own.g, b / own.b);
				});
			}

			if (dials.has(Tach)) {
				const needle = dials.get(Tach);

				needle.scale.x = Math.max(0.01, revs) / needle.userData.length;
				showSpeed(pose.speed);
			}

			const [left, eyeUp, eyeForward] = BikeCockpit.eye;
			const forward = eyeForward - (context.camera.aspect < 1 ? UprightBack : 0);
			const up = eyeUp - (context.camera.aspect > WideAspect ? WideDown : 0);

			time += deltaTime || 0;
			holder.rotation.set(0, pose.heading, getRiderTilt(controls));
			inside.position.set(-left, -up, -forward);

			if (!isStill.matches && !ride.isStalled) {
				inside.position.y += Math.sin(time * ShakeSpeed) * Shake;
			}

			// a turn to the right is positive steer and goes to -x
			bar.quaternion.setFromAxisAngle(steering, -(isMoto ? getBarTurn(pose) : pose.steer * BarTurn));
		},

		draw(): void {
			// until the last piece is there nothing is shown
			if (state === 'loaded' && context.mapShare < 1 && isComplete()) {
				state = 'ready';
			}

			if (!holder.visible || context.mapShare === 1 || state !== 'ready') {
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
