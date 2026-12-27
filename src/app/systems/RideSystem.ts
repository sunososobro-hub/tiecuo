import System from "../System";
import ControlsSystem from "./ControlsSystem";
import StreetSystem from "./StreetSystem";
import PeopleSystem from "./PeopleSystem";
import TerrainSystem from "./TerrainSystem";
import TileSystem from "./TileSystem";
import Menu from "../menu/menuState";
import {startOnRoad} from "../../lib/game/startOnRoad";
import getActionDock from "../world/story/ActionDock";
import DriveSounds from "../controls/DriveSounds";
import CarRadio from "../radio/CarRadio";
import getVehicleSpec from "../vehicles/specs";
import {
	createDriveState, DriveState, findVehicle, getExitSpot, getFootprint, Pose, VehicleSpec
} from "../vehicles/drive";
import {Ride} from "../controls/FreeControlsNavigator";
import MathUtils from "~/lib/math/MathUtils";
import {createOwnCar, Lane, place, placeCar, ScooterKinds, Vehicle} from "../../lib/game/traffic";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";
import {ScooterInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// Any vehicle that is seen on the map can be got into, driven and left (#309). How that goes is partmoor's `drive`;
// this is where this game's vehicles come from: the traffic, the parked scooters of the tiles and the ones left behind

/** 估：離車身多近可以上車，公尺 */
const Reach = 1.6;
/** Only vehicles this near are looked at, or are in the way, metres */
const Around = 20;
const BodyRadius = 0.4;
/** 估：最多記得幾台開過的車 */
const MaxOwned = 16;
const RestoreEvery = 1;
/** How long a drive waits for the road to load before it begins where one stands, seconds */
const RoadWait = 8;

/** A vehicle somebody has been in: it stays where it was left */
export interface Owned {
	/** What is drawn. `s` follows the meters driven, for the wheels */
	vehicle: Vehicle;
	pose: DriveState;
	spec: VehicleSpec;
}

interface Candidate {
	pose: Pose;
	spec: VehicleSpec;
	/** Takes it from where it was */
	take: () => Owned;
}

const getScale = (x: number, z: number): number => MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);

export default class RideSystem extends System {
	/** Drawn by StreetSystem, the one being driven included */
	public readonly owned: Owned[] = [];
	private current: Owned = null;
	private ride: Ride = null;
	/** Circles of the vehicles around the one being driven, map units */
	private obstacles: {x: number; z: number; radius: number}[] = [];
	/** Parked scooters of the tiles that were taken: a tile that is loaded again has them again */
	private readonly taken: Set<string> = new Set();
	private restoreWait: number = 0;
	/** 飆車 (#532): put into a car once, as soon as one stands */
	private hasStarted: boolean = false;
	private roadWait: number = RoadWait;
	private readout: HTMLElement = null;
	private readonly sounds: DriveSounds = new DriveSounds(() => this.systemManager.getSystem(ControlsSystem).soundGraph);
	private readonly radio: CarRadio = new CarRadio(() => this.systemManager.getSystem(ControlsSystem).soundGraph);

	public postInit(): void {
	}

	/** The one being driven, or null */
	public get driven(): Owned | null {
		return this.current;
	}

	private keep(vehicle: Vehicle, pose: Pose, spec: VehicleSpec): Owned {
		const owned: Owned = {vehicle, pose: createDriveState(pose), spec};
		owned.pose.run = vehicle.s;
		this.owned.push(owned);

		if (this.owned.length > MaxOwned) {
			this.owned.shift();
		}

		return owned;
	}

	/** Every vehicle near the point: left behind ones, the traffic and the scooters parked at the roadside */
	private *getAround(x: number, z: number, scale: number): Generator<Candidate> {
		for (const owned of this.owned) {
			if (owned !== this.current && Math.hypot(owned.pose.x - x, owned.pose.z - z) < Around * scale) {
				yield {pose: owned.pose, spec: owned.spec, take: (): Owned => owned};
			}
		}

		yield* this.getTraffic(x, z, scale);
		yield* this.getParked(x, z, scale);
		yield* this.getOwnAtTheDoor(x, z, scale);
	}

	/** The one the player came home with (#292) */
	private *getOwnAtTheDoor(x: number, z: number, scale: number): Generator<Candidate> {
		const people = this.systemManager.getSystem(PeopleSystem);
		const parked = people.parked;

		if (!parked || Math.hypot(parked.x - x, parked.z - z) > Around * scale) {
			return;
		}

		const vehicle: Vehicle = parked.kind === 'car' ? createOwnCar(parked.color) : {
			type: 'scooter', kind: parked.color % ScooterKinds, paint: 0, rider: 0, length: getVehicleSpec('scooter', 0).length,
			s: 0, forward: true, left: true, askew: 0
		};
		const spec = getVehicleSpec(vehicle.type, vehicle.kind);

		yield {
			pose: parked, spec, take: (): Owned => {
				people.parked = null;

				return this.keep(vehicle, parked, spec);
			}
		};
	}

	private *getTraffic(x: number, z: number, scale: number): Generator<Candidate> {
		const street = this.systemManager.getSystem(StreetSystem);
		const isBroken = !street.isTraffic;

		for (const lane of street.nearLanes) {
			for (const vehicle of lane.vehicles) {
				if (vehicle.hidden || isBroken && !vehicle.left) {
					continue;
				}

				const at = vehicle.type === 'car' ? placeCar(lane, vehicle, scale, isBroken) : place(lane, vehicle, scale, isBroken);

				if (Math.hypot(at.x - x, at.z - z) < Around * scale) {
					const spec = getVehicleSpec(vehicle.type, vehicle.kind);

					yield {pose: at, spec, take: (): Owned => this.takeFromLane(lane, vehicle, at, spec)};
				}
			}
		}
	}

	private takeFromLane(lane: Lane, vehicle: Vehicle, pose: Pose, spec: VehicleSpec): Owned {
		lane.vehicles = lane.vehicles.filter(other => other !== vehicle);

		return this.keep(vehicle, pose, spec);
	}

	private *getParked(x: number, z: number, scale: number): Generator<Candidate> {
		const size = MathUtils.getTileSizeInMeters(16);
		const reach = Around * scale;

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			const {x: tileX, z: tileZ} = tile.position;

			if (x < tileX - reach || z < tileZ - reach || x > tileX + size + reach || z > tileZ + size + reach) {
				continue;
			}

			for (let color = 0; color < ScooterColors.length; color++) {
				const name: ScooterInstanceType = `scooter${color}`;
				const raw = tile.instanceBuffers.get(name)?.rawLOD0;

				for (let i = 0; raw && i < raw.length; i += 5) {
					const pose = {x: raw[i] + tileX, z: raw[i + 2] + tileZ, heading: raw[i + 4]};

					if (raw[i + 3] === 0 || Math.hypot(pose.x - x, pose.z - z) > reach) {
						continue;
					}

					const spec = getVehicleSpec('scooter', color);

					yield {
						pose, spec, take: (): Owned => {
							this.taken.add(`${name}:${Math.round(pose.x)},${Math.round(pose.z)}`);
							tile.setInstanceScale(name, i, 0);

							return this.keep({
								type: 'scooter', kind: color, paint: 0, rider: 0, length: spec.length, s: 0, forward: true,
								left: true, askew: 0
							}, pose, spec);
						}
					};
				}
			}
		}
	}

	/** A tile that came back has its scooters again: the taken ones go */
	private takeAwayAgain(): void {
		if (this.taken.size === 0) {
			return;
		}

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			for (let color = 0; color < ScooterColors.length; color++) {
				const name: ScooterInstanceType = `scooter${color}`;
				const raw = tile.instanceBuffers.get(name)?.rawLOD0;

				for (let i = 0; raw && i < raw.length; i += 5) {
					const key = `${name}:${Math.round(raw[i] + tile.position.x)},${Math.round(raw[i + 2] + tile.position.z)}`;

					if (raw[i + 3] !== 0 && this.taken.has(key)) {
						tile.setInstanceScale(name, i, 0);
					}
				}
			}
		}
	}

	private getIn(owned: Owned): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		this.current = owned;
		this.ride = {
			state: owned.pose,
			spec: owned.spec,
			scale: getScale(owned.pose.x, owned.pose.z),
			depth: (x, z, radius): number => this.obstacles.reduce(
				(sum, other) => sum + Math.max(0, radius + other.radius - Math.hypot(other.x - x, other.z - z)), 0
			),
			onDrive: (input, hit, seconds): void =>
				this.sounds.update(seconds, owned.pose.speed, input.throttle, input.handbrake, hit, owned.spec.maxSpeed)
		};

		// only the truck has its sounds so far: two wheels stay quiet
		if (owned.spec.lean === 0) {
			this.sounds.start();
		}

		this.findObstacles();
		controls.getIn(this.ride);
	}

	private getOut(): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {state, spec, scale} = this.ride;
		const spot = getExitSpot(state, spec, BodyRadius, scale, (x, z) => {
			const ground = heights.getHeightGlobalInterpolated(x, z, true);

			if (ground === null || controls.collision.isIndoors(x, z, ground) || this.ride.depth(x, z, BodyRadius * scale) > 0) {
				return false;
			}

			const pushed = controls.collision.push(x, z, ground, BodyRadius * scale);

			return Math.hypot(pushed.x - x, pushed.z - z) < 0.01;
		});

		// boxed in all round: out where one sits, and the walls push from there
		controls.getOut(...(spot ?? [state.x, state.z] as [number, number]));
		this.sounds.stop(true);
		this.current = null;
	}

	private startDrive(seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (Menu.mode !== 'race' || this.hasStarted || Menu.open || controls.walkState !== 'walking') {
			return;
		}

		const {x, z} = controls.personPosition;
		const scale = getScale(x, z);
		const road = startOnRoad(this.systemManager.getSystem(StreetSystem).nearLanes, x, z, scale);
		this.roadWait -= seconds;

		if (!road && this.roadWait > 0) {
			return;
		}

		const vehicle = createOwnCar(Math.floor(Math.random() * 100));
		const pose = road ?? {x, z, heading: Math.PI / 2 - controls.walkYaw};

		this.hasStarted = true;
		this.getIn(this.keep(vehicle, pose, getVehicleSpec('car', vehicle.kind)));
	}

	private findObstacles(): void {
		const {x, z} = this.current.pose;
		const {scale} = this.ride;

		this.obstacles = [];

		// the parked scooters of the tiles are walls already (WalkCollision)
		for (const {pose, spec} of [...this.getTraffic(x, z, scale), ...this.owned.filter(other => other !== this.current)]) {
			this.obstacles.push(...getFootprint(pose, spec, scale));
		}
	}

	private updateReadout(): void {
		// the panels hide what is only for walking
		document.body.classList.toggle('riding', this.current !== null);

		if (!this.current) {
			if (this.readout) {
				this.readout.hidden = true;
			}

			return;
		}

		if (!this.readout) {
			this.readout = document.createElement('div');
			this.readout.dataset.ride = '';
			this.readout.style.cssText = 'position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom, 0px) + 30px);' +
				'transform:translateX(-50%);z-index:5;pointer-events:none;white-space:nowrap;padding:4px 12px;border-radius:14px;' +
				'background:rgba(20,17,13,.72);color:#e8e0d0;font:14px sans-serif;';
			document.body.appendChild(this.readout);
		}

		const hint = window.matchMedia('(pointer: coarse)').matches ? '左邊拖＝開' : 'W S A D 開，空白煞車';
		const text = `${Math.round(Math.abs(this.current.pose.speed) * 3.6)} km/h　${hint}`;

		this.readout.hidden = false;

		if (this.readout.textContent !== text) {
			this.readout.textContent = text;
		}
	}

	public update(deltaTime: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		// Flying off or jumping elsewhere leaves the vehicle where it is
		if (this.current && controls.ride !== this.ride) {
			this.current = null;
			this.sounds.stop(false);
		}

		this.restoreWait -= deltaTime || 0;

		if (this.restoreWait <= 0) {
			this.restoreWait = RestoreEvery;
			this.takeAwayAgain();
		}

		this.updateReadout();
		this.radio.update(this.current !== null && !Menu.open && controls.strain !== null, controls.strain?.chased ?? false);

		// Made with the camera, in the first update of the controls
		if (!controls.collision) {
			return;
		}

		this.startDrive(deltaTime || 0);

		const dock = getActionDock();

		if (this.current) {
			this.current.vehicle.s = this.current.pose.run;
			this.findObstacles();
			dock.show('Q', '下車', () => this.getOut());

			return;
		}

		let found: Candidate = null;

		if (controls.walkState === 'walking') {
			const {x, z} = controls.personPosition;
			const scale = getScale(x, z);

			found = findVehicle(this.getAround(x, z, scale), x, z, Reach, scale);
		}

		if (found) {
			dock.show('Q', found.spec.lean > 0 ? '騎車' : '上車', () => this.getIn(found.take()));
		} else {
			dock.hide('Q');
		}
	}
}
