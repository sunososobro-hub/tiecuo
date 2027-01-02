import * as THREE from 'three/webgpu';
import {attribute, positionGeometry, uniform} from 'three/tsl';
import letGo from "~/app/three/letGo";
import {ThreeContext, ThreePart} from "~/app/three/parts";
import {
	Copies, getViewDistance, KeepSeconds, MidMeters, NearMeters, PhoneMidMeters, RetryAfter, Stickiness
} from "~/app/three/cars";
import {CarPictures, createCarGeometries, createCarPictures, getCarMaterials} from "~/app/three/carMaterials";
import {createSolidGeometry, createSolidMaterial} from "~/app/three/tiltedScooters";
import standOwned from "~/app/three/standOwned";
import {isPhone} from "~/app/three/engineChoice";
import StreetSystem from "~/app/systems/StreetSystem";
import PeopleSystem from "~/app/systems/PeopleSystem";
import RideSystem from "~/app/systems/RideSystem";
import ControlsSystem from "~/app/systems/ControlsSystem";
import Menu from "~/app/menu/menuState";
import {CarLevel} from "~/app/world/street/carModels";
import loadMotorcycle, {BikePiece, MotorcycleModel} from "~/app/world/street/motorcycleModel";
import {getBarTurn, getRiderShift} from "~/app/vehicles/driveFeel";
import {MotoAccent, MotoPaints, Vehicle} from "~/lib/game/traffic";

// The motorcycles (#1335): those of the traffic, those left at the kerb, and the one the player rides, with the rider on it.
// Drawn as the cars are, in the same materials: three levels by distance, wheels that turn, a handlebar that steers, a light that says it brakes

/** 估：metres from the eyes; farther one is too small to see */
const Reach = 180;
/** 估：standing on its stand it leans to its left, the handlebar turned to the lock, radians */
const Parked = {lean: -0.16, bar: -0.42};
/** On its side it lies on the end of its handlebar and on the peg */
const Lying = {angle: 1.32, lift: 0.15};
const HalfLength = 1.05;
/** 估：on a phone the one the player rides, three metres before the camera, is the middle version: 15 000 triangles, not 60 000 */
const PhoneNear = 2.5;

/** One moment of one motorcycle. Radians; `lean` and `bar` to the right */
interface Shown {
	vehicle: Vehicle;
	x: number;
	y: number;
	z: number;
	heading: number;
	slope: number;
	dive: number;
	lean: number;
	bar: number;
	scale: number;
	/** 0 nobody on it, 1 ridden, 2 and braking */
	lights: number;
}

/** One piece of it at one level, for all that show it */
class Piece extends Copies {
	public async load(context: ThreeContext, model: MotorcycleModel, name: BikePiece, pictures: CarPictures): Promise<void> {
		const {solid: paint, glass} = getCarMaterials(context);
		const geometries = createCarGeometries(model.pieces.get(name), this.buffer, true);
		const solid = new THREE.Mesh(geometries.solid, paint);

		Object.assign(solid.userData, pictures);
		solid.castShadow = solid.receiveShadow = true;

		const meshes = [solid, ...(geometries.glass ? [new THREE.Mesh(geometries.glass, glass)] : [])];

		for (const mesh of meshes) {
			await context.warmup.prepare(mesh);
		}

		this.setMeshes(meshes);
	}

	public dispose(): void {
		for (const mesh of this.meshes) {
			mesh.removeFromParent();
			letGo(mesh);
		}

		this.meshes = [];
	}
}

/** The whole of it at one level. It is shown when every piece has come */
class Level {
	public readonly pieces: Map<BikePiece, Piece> = new Map();
	public model: MotorcycleModel = null;
	public idle: number = 0;
	private pictures: CarPictures = null;

	public constructor(private readonly parent: any, private readonly level: CarLevel) {
	}

	public async load(context: ThreeContext): Promise<void> {
		const model = await loadMotorcycle(this.level);
		const whole = [...model.pieces.values()].find(({parts}) => parts.some(({image}) => image));

		this.pictures = await createCarPictures(whole, 1024);

		for (const name of model.pieces.keys()) {
			const piece = new Piece(this.parent);

			await piece.load(context, model, name, this.pictures);
			this.pieces.set(name, piece);
		}

		this.model = model;
	}

	public dispose(): void {
		this.pieces.forEach(piece => piece.dispose());
		Object.values(this.pictures ?? {}).forEach(picture => {
			picture.dispose();
			picture.image.close();
		});
	}
}

export default function createMotorcycles(context: ThreeContext): ThreePart {
	const holder = new THREE.Group();
	const levels: Map<CarLevel, Level> = new Map();
	const loading: Set<CarLevel> = new Set();
	const chosen: WeakMap<Vehicle, CarLevel> = new WeakMap();
	const limits = isPhone() ? [PhoneNear, PhoneMidMeters] : [NearMeters, MidMeters];
	const paints = MotoPaints.map(hex => new THREE.Color(hex));
	const accent = new THREE.Color(MotoAccent);
	const turned = new THREE.Quaternion();
	const sprung = new THREE.Quaternion();
	const angles = new THREE.Euler(0, 0, 0, 'YXZ');
	const Across = new THREE.Vector3(1, 0, 0);
	/** The player seen from behind. 1: as far into a bend to the right as one goes, -1: to the left */
	const shift = uniform(0);
	let rider: any = null;

	context.world.add(holder);

	const ask = (level: CarLevel): Level | null => {
		const known = levels.get(level);

		if (!known && !loading.has(level)) {
			const made = new Level(holder, level);

			loading.add(level);
			made.load(context).then(() => {
				levels.set(level, made);
				loading.delete(level);
			}).catch(e => {
				console.warn(`No motorcycle at level ${level}`, e);
				made.dispose();
				setTimeout(() => loading.delete(level), RetryAfter);
			});
		}

		return known ?? null;
	};

	/** At this distance, or until that has arrived the best there is */
	const pick = (vehicle: Vehicle, distance: number): Level | null => {
		const before = chosen.get(vehicle) ?? CarLevel.Far;
		const found = limits.findIndex((limit, i) => distance < limit * (before <= i ? Stickiness : 1));
		const level: CarLevel = found === -1 ? CarLevel.Far : found;

		chosen.set(vehicle, level);

		const far = ask(CarLevel.Far);

		return (level !== CarLevel.Far && far ? ask(level) ?? levels.get(CarLevel.Mid) : null) ?? far;
	};

	const show = ({vehicle, x, y, z, heading, slope, dive, lean, bar, scale, lights}: Shown): void => {
		const distance = getViewDistance(context, x, y, z, HalfLength * scale, scale);
		const level = distance === null || distance > Reach ? null : pick(vehicle, distance);

		if (!level) {
			return;
		}

		const {model: {pivots, steering}, pieces} = level;
		const paint = paints[vehicle.kind % paints.length];
		const place = new THREE.Vector3(x - holder.position.x, y, z - holder.position.z);
		const pivot = (name: BikePiece): any => new THREE.Vector3(...pivots.get(name));
		const put = (name: BikePiece, at: any, turn: any): void => pieces.get(name)?.add(at, scale, turn, paint, lights, accent);

		// the wheels stay on the road, the rest goes down on its springs
		turned.setFromEuler(angles.set(slope, heading, lean));
		sprung.copy(turned).multiply(new THREE.Quaternion().setFromAxisAngle(Across, dive));
		put('body', place, sprung);

		if (!pivots.has('handlebar')) {
			return;
		}

		const at = new THREE.Vector3(...steering.at);
		const steer = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...steering.axis), -bar);
		const onRoad = (point: any, turn: any): any => point.multiplyScalar(scale).applyQuaternion(turn).add(place);
		const spin = (radius: number): any => new THREE.Quaternion().setFromAxisAngle(Across, vehicle.s / radius % (2 * Math.PI));
		const [front, rear] = [pivot('wheel_front'), pivot('wheel_rear')];
		const [frontRadius, rearRadius] = [front.y, rear.y];

		put('handlebar', onRoad(pivot('handlebar').sub(at).applyQuaternion(steer).add(at), sprung), sprung.clone().multiply(steer));
		put('wheel_front', onRoad(front.sub(at).applyQuaternion(steer).add(at), turned), turned.clone().multiply(steer).multiply(spin(frontRadius)));
		put('wheel_rear', onRoad(rear, turned), turned.clone().multiply(spin(rearRadius)));
	};

	/** Hands on the grips and feet on the pegs in every lean: the corners go between three ways to sit */
	const createRider = (): any => {
		const {motorcyclists} = context.systemManager.getSystem(StreetSystem);

		if (!motorcyclists) {
			return null;
		}

		const {near: [model], right, left, picture} = motorcyclists;
		const geometry = createSolidGeometry({model});
		const away = (to: Float32Array): any => new THREE.BufferAttribute(to.map((value, i) => value - model.position[i]), 3);

		geometry.setAttribute('toRight', away(right));
		geometry.setAttribute('toLeft', away(left));

		const mesh = new THREE.Mesh(geometry, createSolidMaterial(context, picture, positionGeometry
			.add(attribute('toRight', 'vec3').mul(shift.max(0)))
			.add(attribute('toLeft', 'vec3').mul(shift.negate().max(0)))));

		mesh.castShadow = mesh.receiveShadow = true;
		mesh.frustumCulled = false;
		mesh.visible = false;
		context.warmup.prepare(mesh).then(() => holder.add(mesh));

		return mesh;
	};

	return {
		update(deltaTime: number): void {
			const {systemManager, camera, pivot} = context;
			const street = systemManager.getSystem(StreetSystem);
			const ride = systemManager.getSystem(RideSystem);
			const {isThirdPerson} = systemManager.getSystem(ControlsSystem);
			const owned = ride.owned.filter(({vehicle}) => vehicle.type === 'moto');

			if (rider) {
				rider.visible = false;
			}

			if (owned.length === 0 && street.motorcycles.length === 0 && levels.size === 0) {
				return;
			}

			levels.forEach(level => level.pieces.forEach(piece => piece.count = 0));
			// near the camera: graphics cards count in floats
			holder.position.set(Math.round(camera.position.x + pivot.x), 0, Math.round(camera.position.z + pivot.y));

			for (const {vehicle, x, y, z, heading, pitch, scale, isParked} of street.motorcycles) {
				show({
					vehicle, x, y, z, heading, scale, slope: pitch, dive: 0,
					lean: isParked ? Parked.lean : 0, bar: isParked ? Parked.bar : 0, lights: isParked ? 0 : 1
				});
			}

			for (const one of owned) {
				const isRidden = one === ride.driven;
				const stance = standOwned(context, one, isRidden, ride.scale, Lying);

				if (!stance) {
					continue;
				}

				const {pose: {x, z, heading}, vehicle, tip, pose, spec} = one;
				const {scale} = ride;

				// asked for in time, also through the rider's own eyes: only three/scooterCockpit.ts draws it then
				const isMine = isRidden && Menu.mode !== 'infect' && street.askMotorcyclists();

				if (isMine && !rider) {
					rider = createRider();
				}

				if (isRidden && !isThirdPerson) {
					ask(CarLevel.Far);
					continue;
				}

				show({
					vehicle, x, z, heading, scale, ...stance,
					lean: isRidden || tip ? stance.lean : Parked.lean, bar: isRidden ? getBarTurn(pose) : tip ? 0 : Parked.bar,
					lights: !isRidden ? 0 : ride.isBraking ? 2 : 1
				});

				// the player is drawn with the other people (PeopleSystem, world/infection); this one sits there until they have come.
				// Nobody floats there without the motorcycle
				if (isMine && rider && levels.size > 0 && !systemManager.getSystem(PeopleSystem).isRiderDrawn) {
					rider.visible = true;
					rider.position.set(x - holder.position.x, stance.y, z - holder.position.z);
					rider.quaternion.setFromEuler(angles.set(stance.slope + stance.dive, heading, stance.lean));
					rider.scale.setScalar(scale);
					shift.value = getRiderShift(pose.lean, spec.lean);
				}
			}

			for (const [key, level] of levels) {
				const count = Math.max(...[...level.pieces.values()].map(piece => piece.count));

				level.pieces.forEach(piece => piece.show());
				level.idle = count > 0 ? 0 : level.idle + deltaTime;

				if (key === CarLevel.Near && level.idle > KeepSeconds) {
					level.dispose();
					levels.delete(key);
				}
			}
		}
	};
}
