import * as THREE from 'three/webgpu';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import ControlsSystem from "~/app/systems/ControlsSystem";
import RideSystem from "~/app/systems/RideSystem";
import CarShell from "~/app/three/carShell";
import ModelLibrary from "~/app/world/ModelLibrary";
import parseGLB, {GLBImage, GLBPart, GLBGeometry} from "~/app/objects/models/parseGLB";
import weather from "~/app/world/weather/Weather";
import {getWiperReach, turnWipers} from "~/lib/game/wipers";

// The inside of the car one drives, seen through one's own eyes (#569): the library's cockpit, hung around the eyes,
// and the car's own body around it

const File = 'styles/modern/realistic/vehicles/offroad_cockpit.glb';
/** Where the driver's eyes are in the model, metres: left, up, forward. Far enough back and low enough that the dials and the wheel
 * are in view at the usual 40° (#569) */
const Eye = new THREE.Vector3(0.36, 1.43, -0.65);
/** The middle of the steering wheel in the model, and how far it turns at full lock, radians */
const Wheel = new THREE.Vector3(0.36, 1.115, 0.075);
const WheelTurn = 2.2;
/** Where the two wipers are hung in the model, how far they sweep up from rest, radians, and about what: out of the windshield */
const Wipers: Record<string, InstanceType<typeof THREE.Vector3>> = {
	wiper_l: new THREE.Vector3(0.431, 1.189, 0.624),
	wiper_r: new THREE.Vector3(-0.194, 1.189, 0.624)
};
const WiperSweep = 1.5;
const Glass = new THREE.Vector3(0, 0.39, 0.92).normalize();
/** The model is this wide in the car it was made for, metres */
const MadeFor = 1.85;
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
	const wipers: any[] = [];
	let wiping = 0;
	let isAsked = false;
	// its own picture over the town's, as the hands have: nearer than the town's camera sees, and nothing goes through it
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 8);
	const sun = new THREE.DirectionalLight();
	const skyLight = new THREE.HemisphereLight();

	// the wheel turns about its own middle
	wheel.position.copy(Wheel);
	inside.add(wheel);
	holder.add(inside, shell.group);
	holder.visible = false;
	scene.add(sun, sun.target, skyLight, holder);

	const load = async (): Promise<void> => {
		const model = parseGLB(await ModelLibrary.loadRemote(File));

		for (const part of model.parts) {
			const mesh = await createMesh(model, part);
			const isWheel = part.node === 'steering_wheel';

			if (isWheel) {
				mesh.position.copy(Wheel).negate();
				wheel.add(mesh);
			} else if (Wipers[part.node]) {
				const arm = new THREE.Group();

				arm.position.copy(Wipers[part.node]);
				mesh.position.copy(Wipers[part.node]).negate();
				arm.add(mesh);
				wipers.push(arm);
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
			const across = spec.width / MadeFor;

			holder.rotation.y = state.heading;
			inside.scale.x = across;
			inside.position.set(-Eye.x * across, -Eye.y, -Eye.z);
			wheel.rotation.z = state.steer * WheelTurn;
			wiping = turnWipers(wiping, weather.state.rain, deltaTime);

			for (const arm of wipers) {
				arm.quaternion.setFromAxisAngle(Glass, -WiperSweep * getWiperReach(wiping));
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
