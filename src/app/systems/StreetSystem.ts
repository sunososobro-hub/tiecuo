import System from "../System";
import SceneSystem from "./SceneSystem";
import TerrainSystem from "./TerrainSystem";
import TileSystem from "./TileSystem";
import ControlsSystem from "./ControlsSystem";
import PeopleSystem from "./PeopleSystem";
import RideSystem, {Owned} from "./RideSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager, {ModelSourceBuffers} from "../objects/models/ModelManager";
import OldEngineCars from "../world/street/OldEngineCars";
import loadRiders, {Riders} from "../world/street/riders";
import {isThreeEngine} from "../three/engineChoice";
import ModelLibrary from "../world/ModelLibrary";
import MathUtils from "~/lib/math/MathUtils";
import RoadSpace from "~/lib/tile-processing/tile3d/taiwan/roadSpace";
import {
	createLane, createOwnCar, drive, getFootprint, isMountainRoad, isOnRoad, Lane, place, placeCar, Placed, RoadLine, ScooterKinds, Shown,
	unpackRoads, Vehicle
} from "../../lib/game/traffic";
import {isOverlapping, isSameWay} from "../../lib/game/footprint";
import {CarKinds, getAxleReach} from "../../lib/game/cars";
import {DAY} from "../../street/story";
import {nobodyAlive} from "../../lib/game/tuning";

// Cars and scooters on the roads (#24): a town has more of them than people on foot. They stop for good when it breaks out

/** Cars are shown when the camera is this low above the ground, metres */
const MaxViewHeight = 400;
const ViewRadius = 180;
const LookEvery = 1;
const MaxDeltaTime = 0.1;
/** Riders and their scooters are drawn in full this near the camera, metres. Farther they have a tenth of the triangles */
const RiderNearDistance = 35;
/** 估：藏起來的車要離別台這麼遠才再出現，公尺 */
const ShowAgain = 0.5;

/** A car as it stands on the road */
export interface CarView {
	car: Vehicle;
	x: number;
	y: number;
	z: number;
	heading: number;
	/** The slope it stands on, radians: nose up, left side up */
	pitch: number;
	roll: number;
	/** Map units in a meter */
	scale: number;
	/** The body on its springs, over the wheels: nose down, leaning right (#529) */
	dive: number;
	sway: number;
	/** Nobody sits in it: no lights */
	isParked: boolean;
}

export default class StreetSystem extends System {
	private objects: Map<string, GenericInstancedObject> = null;
	private roads: RoadLine[] = [];
	private readonly lanes: Map<string, Lane> = new Map();
	private near: Lane[] = [];
	private wait: number = 0;
	/** Nobody rides before the people are here: a scooter does not go by itself */
	private ridersReady: boolean = false;
	/** How many vehicles a road gets is in the config on R2: no traffic before that has come or been given up on (#526) */
	private isTuned: boolean = false;
	/** The cars around the player in this frame. The new engine draws them in `three/cars.ts` */
	public cars: CarView[] = [];
	/** Somebody sits in them: until the outbreak */
	public isTraffic: boolean = true;
	private oldEngineCars: OldEngineCars = null;
	/** The player's, at the door */
	private ownCar: Vehicle = null;
	/** The vehicles of the last frame: no other one is drawn into them */
	private shown: Shown[] = [];

	public postInit(): void {
		ModelLibrary.tuned.then(() => this.isTuned = true);
	}

	/** The traffic around: RideSystem takes vehicles out of it (#309) */
	public get nearLanes(): readonly Lane[] {
		return this.near;
	}

	/** Is this the carriageway, of the roads around the camera */
	public isOnRoad(x: number, z: number): boolean {
		return isOnRoad(this.roads, x, z);
	}

	/** Where a thing of `radius` metres meant for (x, z) stands clear of the roads around, or null (roadSpace.ts) */
	public keepOffRoads(x: number, z: number, radius: number, scale: number): [number, number] | null {
		// metres from the point itself: world coordinates are too big to divide and multiply back
		const roads = this.roads.map(({points, half}) => ({
			points: points.map(([px, pz]): [number, number] => [(px - x) / scale, (pz - z) / scale]),
			halfWidth: half / scale
		}));
		const to = new RoadSpace(roads).place(0, 0, radius);

		return to && [x + to[0] * scale, z + to[1] * scale];
	}

	private load(): void {
		const scene = this.systemManager.getSystem(SceneSystem);
		this.objects = new Map();
		const add = (name: string, model: ModelSourceBuffers): GenericInstancedObject => {
			const object = new GenericInstancedObject(model);
			this.objects.set(name, object);
			scene.addInstancedObject(`street_${name}`, object);

			return object;
		};

		if (!isThreeEngine(location.search)) {
			this.oldEngineCars = new OldEngineCars((name, object) => scene.addInstancedObject(name, object));
		}

		const bag = add('bag', ModelManager.getEmptyModel('shoppingBag'));
		ModelManager.loadExactColors('shoppingBag').then(model => bag.setModel(model)).catch(e => console.error(e));
		const levels = Array.from({length: ScooterKinds}, (_, i) => (
			['parked', 'ridden', 'far'].map(level => add(`${level}${i}`, ModelManager.getEmptyModel('scooter')))
		));
		ModelManager.loadScooters()
			.then(models => levels.forEach(([parked, ridden, far], i) => {
				parked.setModel(models[i].parked);
				ridden.setModel(models[i].ridden);
				far.setModel(models[i].far);
			}))
			.catch(e => console.error(e));

		loadRiders()
			.then(({near, far, picture}) => {
				near.forEach((model, i) => add(`rider${i}`, model).picture = picture);
				far.forEach((model, i) => add(`riderFar${i}`, model).picture = picture);
				this.ridersReady = true;
			})
			.catch(e => console.warn('No riders: the model library is not available', e));
	}

	/** The roads of the loaded tiles that come near the point, and their traffic */
	private look(x: number, z: number, scale: number): void {
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const size = MathUtils.getTileSizeInMeters(16);
		const reach = ViewRadius * scale;
		const near: Lane[] = [];
		const seen: Set<string> = new Set();
		this.roads = [];

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			const {x: tileX, z: tileZ} = tile.position;

			if (!tile.roads || x < tileX - reach || z < tileZ - reach || x > tileX + size + reach || z > tileZ + size + reach) {
				continue;
			}

			for (const road of unpackRoads(tile.roads, tileX, tileZ)) {
				const isNear = road.points.some(([px, pz], i) => {
					const [qx, qz] = road.points[i - 1] ?? [px, pz];

					// a long straight piece has no point near its middle
					return Math.hypot((px + qx) / 2 - x, (pz + qz) / 2 - z) < reach + Math.hypot(px - qx, pz - qz) / 2;
				});

				if (!isNear) {
					continue;
				}

				const key = `${road.points[0].join()} ${road.points[road.points.length - 1].join()}`;

				if (seen.has(key)) {
					continue;
				}

				seen.add(key);
				this.roads.push(road);
				let lane = this.lanes.get(key);

				if (!lane) {
					if (!this.isTuned) {
						continue;
					}

					const isMountain = isMountainRoad(road, scale, (px, pz) => heights.getHeightGlobalInterpolated(px, pz, true));

					// the ground is not here yet: next time
					if (isMountain === null) {
						continue;
					}

					lane = createLane(road, scale, isMountain);
					this.lanes.set(key, lane);
				}

				near.push(lane);
			}
		}

		this.near = near;
	}

	public update(deltaTime: number): void {
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {x, y, z} = this.systemManager.getSystem(ControlsSystem).personPosition;
		const ground = heights.getHeightGlobalInterpolated(x, z, true);
		const visible = ground !== null && camera.position.y - ground < MaxViewHeight;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const step = Math.min(MaxDeltaTime, deltaTime || 0);

		this.wait -= step;

		if (this.wait <= 0) {
			this.wait = LookEvery;

			if (visible) {
				this.look(x, z, scale);
			} else {
				this.near = [];
			}
		}

		const people = this.systemManager.getSystem(PeopleSystem);

		if (!this.objects) {
			if (this.near.length === 0 && !people.parked && this.systemManager.getSystem(RideSystem).owned.length === 0) {
				return;
			}

			this.load();
		}

		// with nobody alive nobody drives: the vehicles stand where they were left (#499)
		const broken = people.storyTime >= DAY || nobodyAlive();
		const onFoot = y - ground < 3 ? {x, z} : null;
		const [originX, originZ] = [Math.round(x), Math.round(z)];
		const lists: Map<string, number[]> = new Map(Array.from(this.objects.keys(), name => [name, []]));
		const put = (name: string, px: number, pz: number, heading: number, lift: number = 0): void => {
			const height = heights.getHeightGlobalInterpolated(px, pz, true);

			if (height !== null && Math.hypot(px - x, pz - z) < ViewRadius * scale) {
				lists.get(name).push(px - originX, height + lift, pz - originZ, scale, heading);
			}
		};

		this.cars = [];
		this.isTraffic = !broken;

		const before = this.shown;
		const ride = this.systemManager.getSystem(RideSystem);
		// the ones somebody has been in and the player's own stand where they are: the traffic makes room
		this.shown = ride.owned.map(({vehicle, pose}) => ({vehicle, ...getFootprint(vehicle, pose)}));

		if (people.parked) {
			const {kind, color} = people.parked;

			if (kind === 'car' && this.ownCar?.rider !== color) {
				this.ownCar = createOwnCar(color);
			}

			if (kind === 'car') {
				this.shown.push({vehicle: this.ownCar, ...getFootprint(this.ownCar, people.parked)});
			}
		}

		/** False where it would stand in one that is already there */
		const takeRoom = (vehicle: Vehicle, at: Placed): boolean => {
			const own = getFootprint(vehicle, at);
			const margin = vehicle.hidden ? ShowAgain : 0;
			vehicle.hidden = this.shown.some(other => isOverlapping(own, other, scale, margin) && (broken || isSameWay(own, other)));

			if (!vehicle.hidden) {
				this.shown.push({vehicle, ...own});
			}

			return !vehicle.hidden;
		};

		for (const lane of visible ? this.near : []) {
			if (!broken) {
				drive(lane, step, scale, onFoot, !this.systemManager.getSystem(ControlsSystem).ride, before);
			}

			for (const vehicle of lane.vehicles) {
				if (broken && !vehicle.left) {
					continue;
				}

				if (vehicle.type === 'car') {
					const at = placeCar(lane, vehicle, scale, broken);

					if (Math.hypot(at.x - x, at.z - z) < ViewRadius * scale && takeRoom(vehicle, at)) {
						this.addCar(vehicle, at, scale);
					}

					continue;
				}

				const at = place(lane, vehicle, scale, broken);

				if (!takeRoom(vehicle, at)) {
					continue;
				}

				const isNear = Math.hypot(at.x - camera.position.x, ground - camera.position.y, at.z - camera.position.z) <
					RiderNearDistance * scale;

				if (broken) {
					put(`${isNear ? 'parked' : 'far'}${vehicle.kind}`, at.x, at.z, at.heading);
				} else if (this.ridersReady) {
					put(`${isNear ? 'ridden' : 'far'}${vehicle.kind}`, at.x, at.z, at.heading);
					put(`${isNear ? 'rider' : 'riderFar'}${vehicle.rider % Riders.length}`, at.x, at.z, at.heading);
				}
			}
		}

		// the ones somebody has been in (#309)
		for (const owned of visible ? ride.owned : []) {
			const {pose, vehicle} = owned;

			if (Math.hypot(pose.x - x, pose.z - z) > ViewRadius * scale) {
				continue;
			}

			if (vehicle.type === 'car') {
				// from the driver's seat the body is left out: the models are not made to be seen from inside
				if (ride.driven !== owned || this.systemManager.getSystem(ControlsSystem).isThirdPerson) {
					this.addCar(vehicle, pose, scale, ride.driven !== owned, pose.pitch, pose.roll, pose);
				}
			} else {
				this.putOwnScooter(put, owned, ride.driven === owned);
			}
		}

		// the player's own, at the door (#292)
		if (visible && people.parked) {
			const {kind, color, x: px, z: pz, heading} = people.parked;

			if (kind === 'car') {
				this.addCar(this.ownCar, {x: px, z: pz, heading}, scale, true, 0, 0, people.parked);
			} else {
				put(`parked${color % ScooterKinds}`, px, pz, heading, this.getDeckLift(people.parked, px, pz));
			}
		}

		for (const {x: px, z: pz, heading, y: lift} of visible ? people.bags : []) {
			put('bag', px, pz, heading, lift);
		}

		for (const [name, object] of this.objects) {
			const list = lists.get(name);

			if (list.length === 0 && object.instanceCount === 0) {
				continue;
			}

			object.position.set(originX, 0, originZ);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.placeInstances(list);
		}

		this.oldEngineCars?.update(this.cars, originX, originZ);
	}

	/** Set by the new engine once it draws the scooters somebody has ridden: those lean (#529) */
	public tilts: boolean = false;

	/** One of the models that were loaded for the street, or null until then */
	public getModel(name: string): GenericInstancedObject | null {
		const object = this.objects?.get(name);

		return object && object.model.indices.length > 3 ? object : null;
	}

	/** Ridden by the player it has its stand up, and seen from behind somebody sits on it */
	private putOwnScooter(
		put: (name: string, x: number, z: number, heading: number, lift?: number) => void, {pose, vehicle}: Owned, isRidden: boolean
	): void {
		// leaning into a bend or lying on its side: three/tiltedScooters.ts draws it
		if (this.tilts) {
			return;
		}

		const lift = this.getDeckLift(pose, pose.x, pose.z);

		put(`${isRidden ? 'ridden' : 'parked'}${vehicle.kind}`, pose.x, pose.z, pose.heading, lift);

		if (isRidden && this.ridersReady && this.systemManager.getSystem(ControlsSystem).isThirdPerson) {
			put('rider0', pose.x, pose.z, pose.heading, lift);
		}
	}

	/** On its four wheels */
	/** How far above the ground what somebody has been in stands: on a bridge it came up to (#686) */
	private getDeckLift(one: object, x: number, z: number): number {
		const {collision} = this.systemManager.getSystem(ControlsSystem);
		const ground = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);

		return ground === null || !collision ? 0 : collision.followDeck(one, x, z, ground) - ground;
	}

	/** @param onDeck what a vehicle is followed by onto bridges: those of the player. The traffic stays on the ground */
	private addCar(
		car: Vehicle, {x, z, heading}: Placed, scale: number, isParked: boolean = false, dive: number = 0, sway: number = 0, onDeck: object = null
	): void {
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {width} = CarKinds[car.kind];
		const [front, rear] = getAxleReach(CarKinds[car.kind]);
		const [sin, cos] = [Math.sin(heading) * scale, Math.cos(heading) * scale];
		const {collision} = this.systemManager.getSystem(ControlsSystem);
		const middle = onDeck && heights.getHeightGlobalInterpolated(x, z, true);
		const under = middle === null || !onDeck || !collision ? null : collision.followDeck(onDeck, x, z, middle);
		const at = (ahead: number, left: number): number => {
			const [px, pz] = [x + sin * ahead + cos * left, z + cos * ahead - sin * left];
			const ground = heights.getHeightGlobalInterpolated(px, pz, true);

			return under === null ? ground : collision.getWheelHeight(px, pz, under, ground);
		};
		const [a, b, left, right] = [at(front, 0), at(rear, 0), at(0, width / 2), at(0, -width / 2)];

		if (a === null || b === null || left === null || right === null) {
			return;
		}

		const slope = (a - b) / (front - rear);

		this.cars.push({
			car, x, z, heading, scale, isParked, dive, sway,
			y: b - slope * rear,
			pitch: Math.atan(slope / scale),
			roll: Math.atan((left - right) / (width * scale))
		});
	}
}
