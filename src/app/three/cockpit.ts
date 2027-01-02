import * as THREE from 'three/webgpu';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import ControlsSystem from "~/app/systems/ControlsSystem";
import RideSystem from "~/app/systems/RideSystem";
import CarShell from "~/app/three/carShell";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB, {GLBImage, GLBPart, GLBGeometry} from "~/app/objects/models/parseGLB";
import weather from "~/app/world/weather/Weather";
import {getWiperReach, turnWipers} from "~/lib/game/wipers";
import {poseWheel} from "~/app/three/steeringWheel";
import {applyCockpitSockets, CarCockpit, Turning} from "~/app/vehicles/cockpitMounts";

// The inside of the car one drives, seen through one's own eyes (#569): the library's cockpit, hung around the eyes,
// and the car's own body around it

// Where the eyes are in it and what turns about what is in the model (cockpitMounts.ts, #1467)

const File = 'styles/modern/realistic/vehicles/offroad_cockpit.glb';
/** Its name in modelSlots.json */
const Slot = 'cockpitCar';
/** How far the wipers sweep up from rest, radians */
const WiperSweep = 1.5;
/** `eye.left` of the cars that have this inside; trucks and buses sit otherwise */
const CarSeat = 0.38;
/** There is a roof over it: this much of the sun comes in. 估 */
const SunInside = 0.5;

export async function createPicture(image: GLBImage, isColor: boolean): Promise<any> {
	const picture = new THREE.Texture(await createImageBitmap(new Blob([image.bytes], {type: image.type})));

	picture.flipY = false;
	picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
	picture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	picture.needsUpdate = true;

	return picture;
}

/** The pictures of one file, by where they are in it: several parts have the same ones, and the graphics card needs each once */
export type KnownPictures = Map<string, Promise<any>>;

/** @param known left out: every part gets its own pictures */
export async function createMesh(
	model: GLBGeometry, {start, count, image, material, node}: GLBPart, known: KnownPictures = new Map()
): Promise<any> {
	const open = (picture: GLBImage, isColor: boolean): Promise<any> => {
		const key = `${picture.bytes.byteOffset} ${isColor}`;

		if (!known.has(key)) {
			known.set(key, createPicture(picture, isColor));
		}

		return known.get(key);
	};

	const geometry = new THREE.BufferGeometry();
	const indices = model.indices.slice(start, start + count);

	geometry.setAttribute('position', new THREE.BufferAttribute(model.position, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(model.normal, 3));
	geometry.setAttribute('uv', new THREE.BufferAttribute(model.uv, 2));
	geometry.setAttribute('color', new THREE.BufferAttribute(model.color, 3));
	geometry.setIndex(new THREE.BufferAttribute(indices, 1));

	const look = new THREE.MeshStandardNodeMaterial({
		vertexColors: true, side: THREE.DoubleSide, roughness: material.roughness, metalness: material.metalness,
		transparent: material.isBlended, opacity: material.color[3], depthWrite: !material.isBlended
	});

	if (image) {
		look.map = await open(image, true);
	}

	if (material.surface) {
		look.roughnessMap = look.metalnessMap = await open(material.surface, false);
	}

	if (material.normal) {
		look.normalMap = await open(material.normal, false);
		// glTF counts up the picture the other way
		look.normalScale.set(1, -1);
	}

	// the dials glow, so they are read at night
	if (material.name === 'GaugeLight' || material.name === 'Needle') {
		look.emissive = new THREE.Color(...material.color.slice(0, 3));
	}

	const mesh = new THREE.Mesh(geometry, look);

	mesh.name = node;
	// around the eyes: never out of view as a whole
	mesh.frustumCulled = false;

	return mesh;
}

export default function createCockpit(context: ThreeContext): ThreePart {
	const holder = new THREE.Group();
	const inside = new THREE.Group();
	const wheel = new THREE.Group();
	const shell = new CarShell();
	const wipers: {arm: any; axis: any}[] = [];
	let wiping = 0;
	let isAsked = false;
	// its own picture over the town's, as the hands have: nearer than the town's camera sees, and nothing goes through it
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 8);
	const sun = new THREE.DirectionalLight();
	const skyLight = new THREE.HemisphereLight();

	holder.add(inside, wheel, shell.group);
	holder.visible = false;
	scene.add(sun, sun.target, skyLight, holder);

	const load = async (): Promise<void> => {
		const model = parseGLB(await ModelLibrary.loadRemote(File));

		applyCockpitSockets(CarCockpit, {...model.sockets, ...ModelLibrary.getSockets(Slot)});

		for (const part of model.parts) {
			const mesh = await createMesh(model, part);
			const wiper: Turning = CarCockpit.wipers[part.node];

			if (part.node === 'steering_wheel') {
				mesh.position.set(...CarCockpit.steering.at).negate();
				wheel.add(mesh);
			} else if (wiper) {
				const arm = new THREE.Group();

				arm.position.set(...wiper.at);
				mesh.position.set(...wiper.at).negate();
				arm.add(mesh);
				wipers.push({arm, axis: new THREE.Vector3(...wiper.axis)});
				inside.add(arm);
			} else {
				inside.add(mesh);
			}
		}
	};

	return {
		update(deltaTime: number): void {
			const controls = context.systemManager.getSystem(ControlsSystem);
			const {ride} = controls;

			holder.visible = Boolean(ride) && !controls.isThirdPerson && ride.spec.lean === 0 && ride.spec.eye.left === CarSeat;

			if (!holder.visible) {
				return;
			}

			if (!isAsked) {
				isAsked = true;
				load().catch(e => console.warn('No inside for the car', e));
			}

			const {state, spec} = ride;
			const driven = context.systemManager.getSystem(RideSystem).driven;

			if (driven) {
				shell.show(driven.vehicle.kind, driven.vehicle.paint);
			}

			// the eyes are where the seat is: the body stands around that
			shell.group.position.set(-spec.eye.left, -spec.eye.up, -spec.eye.forward);
			const across = spec.width / CarCockpit.width;
			const [left, up, forward] = CarCockpit.eye;

			holder.rotation.y = state.heading;
			inside.scale.x = across;
			inside.position.set(-left * across, -up, -forward);
			poseWheel(wheel, state.steer, across, CarCockpit);
			wiping = turnWipers(wiping, weather.state.rain, deltaTime);

			for (const {arm, axis} of wipers) {
				arm.quaternion.setFromAxisAngle(axis, -WiperSweep * getWiperReach(wiping));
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
			sun.intensity = context.sun.intensity * SunInside;
			sun.position.copy(context.sun.position).sub(context.sun.target.position);
			skyLight.color.copy(context.skyLight.color);
			skyLight.groundColor.copy(context.skyLight.groundColor);
			skyLight.intensity = context.skyLight.intensity;

			context.renderer.clearDepth();
			context.renderer.render(scene, camera);
		}
	};
}
