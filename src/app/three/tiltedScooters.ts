import * as THREE from 'three/webgpu';
import {attribute, materialRoughness, texture, uv, varying, vec4} from 'three/tsl';
import {ThreeContext, ThreePart} from "~/app/three/parts";
import StreetSystem from "~/app/systems/StreetSystem";
import RideSystem, {Owned} from "~/app/systems/RideSystem";
import ControlsSystem from "~/app/systems/ControlsSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import {toLinear} from "~/app/three/groundNodes";
import {MaterialScale} from "~/app/three/materialScale";
import getStance from "~/app/world/street/stance";
import Menu from "~/app/menu/menuState";

// The scooters somebody has ridden (#529): the street's own are upright, whatever happens. These lean into a bend, dip when
// braked, stand along the slope, and lie on their side after a crash. The models are the ones the street has loaded

/** 估：metres from the camera; farther they are too small to see */
const Reach = 150;
/** How far over it lies, radians: on the end of its handlebar */
const Lying = 1.32;
/** Lying, its middle line is this far above the ground, metres */
const LyingLift = 0.26;

/** For a thing with a place and a turn of its own. The color is the picture's, or the palette's, times that of the points */
export function createSolidMaterial(context: ThreeContext, picture: ImageBitmap | null): any {
	const material = new THREE.MeshStandardNodeMaterial({side: picture ? THREE.DoubleSide : THREE.FrontSide, roughness: 0.8});
	let image = context.materials.palette;

	if (picture) {
		image = new THREE.Texture(picture);
		image.flipY = false;
		image.needsUpdate = true;
	}

	const color = texture(image, uv());

	material.roughnessNode = materialRoughness.mul(MaterialScale.model.roughness).min(1);
	material.colorNode = vec4(toLinear(color.rgb.mul(varying(attribute('color', 'vec3')))), 1);
	material.maskNode = color.a.greaterThan(0.5);

	return material;
}

export function createSolidGeometry({model}: GenericInstancedObject): any {
	const geometry = new THREE.BufferGeometry();

	geometry.setIndex(new THREE.BufferAttribute(model.indices, 1));
	geometry.setAttribute('position', new THREE.BufferAttribute(model.position, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(model.normal, 3));
	geometry.setAttribute('uv', new THREE.BufferAttribute(model.uv, 2));
	geometry.setAttribute('color', new THREE.BufferAttribute(model.color ?? new Float32Array(model.position.length).fill(1), 3));

	return geometry;
}

export default function createTiltedScooters(context: ThreeContext): ThreePart {
	const holder = new THREE.Group();
	const geometries: Map<object, any> = new Map();
	const materials: Map<ImageBitmap | null, any> = new Map();
	/** Meshes by what they show, as many as were ever seen at once */
	const pool: Map<object, any[]> = new Map();
	const used: Map<object, number> = new Map();
	const turn = new THREE.Quaternion();
	const angles = new THREE.Euler(0, 0, 0, 'YXZ');

	context.world.add(holder);

	const show = (object: GenericInstancedObject, x: number, y: number, z: number, scale: number): void => {
		const {model, picture} = object;

		if (!geometries.has(model)) {
			geometries.set(model, createSolidGeometry(object));
		}

		if (!materials.has(picture)) {
			materials.set(picture, createSolidMaterial(context, picture));
		}

		const meshes = pool.get(model) ?? [];
		const count = used.get(model) ?? 0;
		pool.set(model, meshes);
		used.set(model, count + 1);

		if (!meshes[count]) {
			const made = new THREE.Mesh(geometries.get(model), materials.get(picture));

			made.castShadow = made.receiveShadow = true;
			meshes.push(made);
			context.warmup.prepare(made).then(() => holder.add(made));
		}

		const mesh = meshes[count];

		mesh.visible = true;
		mesh.position.set(x, y, z);
		mesh.quaternion.copy(turn);
		mesh.scale.setScalar(scale);
	};

	const place = ({pose, vehicle, spec, tip}: Owned, isRidden: boolean, isSeen: boolean, scale: number): void => {
		const {systemManager} = context;
		const street = systemManager.getSystem(StreetSystem);
		const heights = systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const body = street.getModel(`${isRidden ? 'ridden' : 'parked'}${vehicle.kind}`);
		const {x, z, heading, lean} = pose;
		const {collision} = systemManager.getSystem(ControlsSystem);
		const ground = heights.getHeightGlobalInterpolated(x, z, true);
		// on a bridge it came up to (#686)
		const under = ground === null ? null : collision.followDeck(pose, x, z, ground);
		const stance = getStance(
			(px, pz) => {
				const land = heights.getHeightGlobalInterpolated(px, pz, true);

				return under === null ? land : collision.getWheelHeight(px, pz, under, land);
			},
			pose, spec.length, scale
		);

		if (!body || !stance) {
			return;
		}

		const share = tip ? tip.share * tip.share : 0;

		angles.set(stance.pitch - (isRidden ? 0 : pose.pitch ?? 0), heading, isRidden ? lean : (tip?.side ?? 0) * Lying * share);
		turn.setFromEuler(angles);

		const at: [number, number, number, number] = [
			x - holder.position.x, stance.y + LyingLift * share * scale, z - holder.position.z, scale
		];

		// through the rider's own eyes only three/scooterCockpit.ts draws it
		if (!isRidden || isSeen) {
			show(body, ...at);
		}

		// whoever plays one of the dead is drawn with the other people (world/infection)
		const rider = isRidden && isSeen && Menu.mode !== 'infect' && street.getModel('rider0');

		if (rider) {
			show(rider, ...at);
		}
	};

	return {
		update(): void {
			const {systemManager, camera, pivot} = context;
			const street = systemManager.getSystem(StreetSystem);
			const ride = systemManager.getSystem(RideSystem);
			const scooters = ride.owned.filter(({vehicle}) => vehicle.type === 'scooter');

			street.tilts = true;
			used.clear();
			pool.forEach(meshes => meshes.forEach(mesh => mesh.visible = false));

			if (scooters.length === 0) {
				return;
			}

			const [cameraX, cameraZ] = [camera.position.x + pivot.x, camera.position.z + pivot.y];
			const isSeen = systemManager.getSystem(ControlsSystem).isThirdPerson;
			const {scale} = ride;

			// near the camera: graphics cards count in floats
			holder.position.set(Math.round(cameraX), 0, Math.round(cameraZ));

			for (const owned of scooters) {
				if (Math.hypot(owned.pose.x - cameraX, owned.pose.z - cameraZ) < Reach * scale) {
					place(owned, owned === ride.driven, isSeen, scale);
				}
			}
		}
	};
}
