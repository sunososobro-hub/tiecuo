import System from "../System";
import ControlsSystem from "./ControlsSystem";
import StreetSystem from "./StreetSystem";
import PeopleSystem from "./PeopleSystem";
import TerrainSystem from "./TerrainSystem";
import TileSystem from "./TileSystem";
import Menu from "../menu/menuState";
import {startOnRoad} from "../../lib/game/startOnRoad";
import offerInteraction from "../world/story/Interact";
import getActionDock from "../world/story/ActionDock";
import DriveSounds from "../controls/DriveSounds";
import CarRadio from "../radio/CarRadio";
import getVehicleSpec, {getVehicleEngineKind} from "../vehicles/specs";
import {
	createDriveState, DriveInput, DriveState, Fallen, findVehicle, getDistanceToVehicle, getExitSpot, getFootprint, getVehiclePoint, Pose, stepFallen, VehicleSpec
} from "../vehicles/drive";
import {CrashPace, getThrow, GrazeHit, HeavyHit, isThrown} from "../vehicles/driveFeel";
import {Ride} from "../controls/FreeControlsNavigator";
import type {TrainHandle} from "../world/train/TrainHandle";
import MathUtils from "~/lib/math/MathUtils";
import {createMoto, createOwnCar, createScooter, Lane, place, placeCar, Vehicle} from "../../lib/game/traffic";
import {
	askedKind, canCall, createKept, createSlideRule, findRoadside, getOffRoad, getRideKey, keepRide, nextKind, OwnRide, parseRide, pointTo, RideKind,
	RideNames
} from "../../lib/game/ownRide";
import {addTrack, setOwnSpot} from "../../lib/game/whereabouts";
import {HuntKey} from "../../lib/game/island";
import FindRide from "../world/story/FindRide";
import BendSign from "../world/story/BendSign";
import RideHint from "../world/story/RideHint";
import type RideGuide from "../vehicles/rideGuide";
import {getRideHelpLevel} from "../rideHelpChoice";
import {HelpLevel, RideHelp} from "../../lib/game/rideHelp";
import SceneSystem from "./SceneSystem";
import Vec3 from "~/lib/math/Vec3";
import {getGameStorage, isDebugMode} from "../debug";
import {isHudHidden} from "../firstVersion";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";
import {Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// Any vehicle that is seen on the map can be got into, driven and left (#309). How that goes is partmoor's `drive`;
// this is where this game's vehicles come from: the traffic, the parked scooters of the tiles and the ones left behind

/** 估：離車身多近可以上車，公尺 */
const Reach = 1.6;
/** Only vehicles this near are looked at, or are in the way, metres */
const Around = 20;
/** 估：高低差這麼多就不在同一層（橋上、橋下），公尺 */
const ApartUp = 2.5;
const BodyRadius = 0.4;
/** 估：最多記得幾台開過的車 */
const MaxOwned = 16;
const RestoreEvery = 1;
/** How long a drive waits for the road to load before it begins where one stands, seconds */
const RoadWait = 8;

/** 估：what a vehicle sends flying without being slowed (#529), and how near its middle has to come, metres */
const LightThings: Tile3DInstanceType[] = ['trafficCone', 'flowerPot'];
const LightReach = 0.5;
/** 估：slower than this one only leans against them, m/s */
const KnockSpeed = 2.5;
/** What can be taken off the map for good */
const Takeable: Tile3DInstanceType[] = [...ScooterColors.map((_, i): Tile3DInstanceType => `scooter${i}`), ...LightThings];
/** 估：sliding sideways faster than this the tyres leave marks, smoke and are heard, m/s */
const MarkSlide = 1.1;
/** 估：a called vehicle keeps this far from the others, metres */
const CallGap = 0.8;
/** 估：this near the own one another call is for another kind, metres */
const Beside = 6;
/** Where it is goes into the browser every so many seconds, and when the page is left */
const KeepEvery = 5;
const MaxEffects = 60;
/** 估：how hard the grass beside the road shakes a motorcycle, a share of a crash, and from which speed, m/s (#1335) */
const Rumble = 0.28;
const RumbleSpeed = 6;

/** Something to be seen for a moment: three/driveEffects.ts takes them. Map units, speeds in m/s */
export type DriveEffect = {x: number; y: number; z: number; scale: number} & (
	{kind: 'sparks' | 'chips'; count: number; vx: number; vz: number} |
	{kind: 'smoke'} |
	/** The end of a stripe of rubber: joined to the last one of the same wheel unless that is `isNew` */
	{kind: 'mark'; wheel: number; isNew: boolean; heading: number; width: number} |
	{kind: 'knocked'; name: string; way: number; speed: number; heading: number; size: number}
);

/** A vehicle somebody has been in: it stays where it was left */
export interface Owned {
	/** What is drawn. `s` follows the meters driven, for the wheels */
	vehicle: Vehicle;
	pose: DriveState;
	spec: VehicleSpec;
	/** On its side after a crash: 0 upright to 1 flat, to which side, and how it still slides, m/s */
	tip?: Fallen & {side: 1 | -1; canLie: (x: number, z: number) => boolean};
}

/** Who wants to know of every knock, and holds the vehicle where it is: 「跑山計分」 (#1442) */
export interface RideWatcher {
	/** It brakes, whatever is pressed */
	isHeld: boolean;
	/** Into something; `isFall`: the rider comes off */
	bump(isFall: boolean): void;
	/** A vehicle was asked for: may it come */
	mayCall(): boolean;
	/** It drives itself in place of the car: 「國道」 (#1566), where nobody gets out either */
	move?(input: DriveInput, pose: DriveState, seconds: number): void;
}

interface Candidate {
	pose: Pose;
	spec: VehicleSpec;
	/** Takes it from where it was */
	take: () => Owned;
}

const getThingKey = (name: string, x: number, z: number): string => `${name}:${Math.round(x)},${Math.round(z)}`;
const getScale = (x: number, z: number): number => MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);

export default class RideSystem extends System {
	/** Drawn by StreetSystem, the one being driven included */
	public readonly owned: Owned[] = [];
	private current: Owned = null;
	/** The last one the player was in, or called: what is pointed out and what comes when it is called (#1401) */
	public mine: Owned = null;
	private finder: FindRide = null;
	private callWait: number = 0;
	private keepWait: number = KeepEvery;
	private isRestored: boolean = false;
	/** One left in deep water is no use to anybody */
	private isMineSunk: boolean = false;
	private ride: Ride = null;
	/** The scenery train (#1163), once it has come */
	public train: TrainHandle = null;
	/** The ride in it, while one is aboard */
	private aboard: Ride = null;
	/** Circles of the vehicles around the one being driven, map units */
	private obstacles: {x: number; z: number; radius: number}[] = [];
	/** Parked scooters of the tiles that were taken: a tile that is loaded again has them again */
	private readonly taken: Set<string> = new Set();
	private restoreWait: number = 0;
	public watcher: RideWatcher = null;
	/** ?debug asked for one, and how long the road may still take */
	private asked: {type: RideKind; wait: number} = null;
	private readout: HTMLElement = null;
	/** The road ahead and the help in its bends, on what `rideHelp.kinds` names (#1408) */
	private guide: RideGuide = null;
	/** Fetched when somebody first gets on one that has it: most never ride */
	private guideKit: typeof RideGuide = null;
	private bendSign: BendSign = null;
	private rideHint: RideHint = null;
	/** Taken by whoever draws them */
	public readonly effects: DriveEffect[] = [];
	/** Time goes slower for the moment of a crash */
	public readonly pace: CrashPace = new CrashPace();
	private hitWait: number = 0;
	private isMarking: boolean = false;
	/** The one being driven is slowed down: its light says so */
	public isBraking: boolean = false;
	private readonly lastMark: {x: number; z: number} = {x: 0, z: 0};
	private readonly sounds: DriveSounds = new DriveSounds(() => this.systemManager.getSystem(ControlsSystem).soundGraph);
	private readonly radio: CarRadio = new CarRadio(() => {
		const graph = this.systemManager.getSystem(ControlsSystem).soundGraph;
		// the radio is inside the car with the player: not dulled
		return graph && {context: graph.context, out: graph.direct};
	});

	public postInit(): void {
		window.addEventListener('pagehide', () => this.keepMine());
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') {
				this.keepMine();
			}
		});
	}

	/** The one being driven, or null */
	public get driven(): Owned | null {
		return this.current;
	}

	/** How much help there is in the bends now, null where there is none to have: times and lists may be kept apart by it (#1408) */
	public get helpLevel(): HelpLevel | null {
		return this.current && this.guide ? this.guide.level : null;
	}

	/** How fast the engine of the one being driven turns, 0 to 1 */
	public get revs(): number {
		return this.sounds.revs;
	}

	/** Map units in a metre, where the last vehicle was got into */
	public get scale(): number {
		return this.ride?.scale ?? 1;
	}

	private keep(vehicle: Vehicle, pose: Pose, spec: VehicleSpec): Owned {
		const owned: Owned = {vehicle, pose: createDriveState(pose), spec};
		owned.pose.run = vehicle.s;
		this.owned.push(owned);

		if (this.owned.length > MaxOwned) {
			// never the one the player looks for
			this.owned.splice(this.owned.findIndex(one => one !== this.mine && one !== this.current), 1);
		}

		return owned;
	}

	/** A vehicle put there to be got into (#768) */
	public leave(type: Vehicle['type'], pose: Pose, car: number = 1): Owned {
		const vehicle = type === 'car' ? createOwnCar(car) : type === 'moto' ? createMoto() : createScooter();

		return this.keep(vehicle, pose, getVehicleSpec(vehicle.type, vehicle.kind));
	}

	/** Every vehicle near the point: left behind ones, the traffic and the scooters parked at the roadside */
	private *getAround(x: number, z: number, scale: number): Generator<Candidate> {
		for (const owned of this.owned) {
			// one that lies in deep water does not start again (#699)
			if (owned !== this.current && Math.hypot(owned.pose.x - x, owned.pose.z - z) < Around * scale && !this.isInWater(owned)) {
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

		const vehicle = createKept(parked);
		const spec = getVehicleSpec(vehicle.type, vehicle.kind);

		yield {
			pose: parked, spec, take: (): Owned => {
				people.parked = null;

				return this.keep(vehicle, parked, spec);
			}
		};
	}

	/** The height under a vehicle that is followed by its pose, on a bridge or on the ground (#686) */
	private getHeight(pose: object, x: number, z: number): number {
		const ground = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true) ?? 0;

		return this.systemManager.getSystem(ControlsSystem).collision.followDeck(pose, x, z, ground);
	}

	private isInWater({pose}: Owned): boolean {
		const {collision} = this.systemManager.getSystem(ControlsSystem);

		// a bridge over it is not the water (#686)
		return collision.isDeep(pose.x, pose.z) && collision.getDeckHeight(pose.x, pose.z, this.getHeight(pose, pose.x, pose.z)) === null;
	}

	private *getTraffic(x: number, z: number, scale: number): Generator<Candidate> {
		const street = this.systemManager.getSystem(StreetSystem);
		const isBroken = !street.isTraffic;
		const controls = this.systemManager.getSystem(ControlsSystem);
		const feet = this.current ? this.getHeight(this.current.pose, x, z) : controls.feetHeight;
		const isUp = controls.collision.getDeckHeight(x, z, feet) !== null;

		for (const lane of street.nearTraffic) {
			for (const vehicle of lane.vehicles) {
				if (vehicle.hidden || isBroken && !vehicle.left) {
					continue;
				}

				const at = vehicle.type === 'car' ? placeCar(lane, vehicle, scale, isBroken) : place(lane, vehicle, scale, isBroken);

				if (Math.hypot(at.x - x, at.z - z) < Around * scale) {
					const spec = getVehicleSpec(vehicle.type, vehicle.kind);

					if (!isUp && !lane.road.isBridge) {
						yield {pose: at, spec, take: (): Owned => this.takeFromLane(lane, vehicle, at, spec)};
						continue;
					}

					// up on a bridge, and whoever looks is below, or the other way round (#686)
					const height = street.getRoadHeight(lane, at);

					if (height === null || Math.abs(height - feet) > ApartUp * scale) {
						continue;
					}

					yield {
						pose: at, spec, take: (): Owned => {
							const owned = this.takeFromLane(lane, vehicle, at, spec);

							controls.collision.putOnDeck(owned.pose, at.x, at.z, height);

							return owned;
						}
					};
				}
			}
		}
	}

	private takeFromLane(lane: Lane, vehicle: Vehicle, pose: Pose, spec: VehicleSpec): Owned {
		lane.vehicles = lane.vehicles.filter(other => other !== vehicle);
		// no part of the traffic any more: that stops for it
		delete vehicle.route;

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
				const name: Tile3DInstanceType = `scooter${color}`;
				const raw = tile.instanceBuffers.get(name)?.rawLOD0;

				for (let i = 0; raw && i < raw.length; i += 5) {
					const pose = {x: raw[i] + tileX, z: raw[i + 2] + tileZ, heading: raw[i + 4]};

					if (raw[i + 3] === 0 || Math.hypot(pose.x - x, pose.z - z) > reach) {
						continue;
					}

					const spec = getVehicleSpec('scooter', color);

					yield {
						pose, spec, take: (): Owned => {
							this.taken.add(getThingKey(name, pose.x, pose.z));
							tile.setInstanceScale(name, i, 0);

							return this.keep(createScooter(color), pose, spec);
						}
					};
				}
			}
		}
	}

	/** A tile that came back has its scooters and cones again: the taken ones go */
	private takeAwayAgain(): void {
		if (this.taken.size === 0) {
			return;
		}

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			for (const name of Takeable) {
				const raw = tile.instanceBuffers.get(name)?.rawLOD0;

				for (let i = 0; raw && i < raw.length; i += 5) {
					if (raw[i + 3] !== 0 && this.taken.has(getThingKey(name, raw[i] + tile.position.x, raw[i + 2] + tile.position.z))) {
						tile.setInstanceScale(name, i, 0);
					}
				}
			}
		}
	}

	private getIn(owned: Owned): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		delete owned.tip;
		this.isMarking = false;
		this.current = this.mine = owned;
		this.isMineSunk = false;
		this.ride = {
			state: owned.pose,
			move: this.watcher?.move && ((input, seconds): void => this.watcher.move(input, owned.pose, seconds)),
			spec: owned.spec,
			scale: getScale(owned.pose.x, owned.pose.z),
			depth: (x, z, radius): number => this.getObstacleDepth(x, z, radius),
			help: (input, seconds): DriveInput => this.watcher?.isHeld ? {throttle: owned.pose.speed > 0.3 ? -1 : 0, steer: 0, handbrake: false} : this.guide ? this.guide.step(input, owned.pose, owned.spec, seconds) : input,
			keepCamera: (x, z): [number, number] => this.guide ? this.guide.keepCamera(x, z) : [x, z],
			onDrive: (input, hit, seconds): void => {
				this.isBraking = input.handbrake || input.throttle * owned.pose.speed < 0;

				if (this.ride.isStalled) {
					return;
				}

				this.feelGround(owned);
				this.sounds.update(seconds, owned.pose.speed, input.throttle, input.handbrake, owned.spec.maxSpeed);
				this.feel(owned, input, hit, seconds);
			}
		};
		this.guide = null;

		if (RideHelp.kinds.includes(owned.vehicle.type)) {
			this.takeGuide(this.ride);
		}

		this.sounds.prepare();

		this.sounds.start(getVehicleEngineKind(owned.vehicle.type, owned.vehicle.kind));

		this.findObstacles();
		controls.getIn(this.ride);
	}

	private takeGuide(ride: Ride): void {
		if (this.guideKit) {
			const street = this.systemManager.getSystem(StreetSystem);

			this.guide = new this.guideKit(() => street.nearLanes.map(({road}) => road), ride.scale);

			return;
		}

		// partmoor's part hangs itself on `Partmoor`
		Promise.all([import('../vehicles/rideGuide'), import('../../../partmoor/bends/bends.js')]).then(([{default: kit}]) => {
			this.guideKit = kit;

			// still the same ride
			if (this.ride === ride && this.current) {
				this.takeGuide(ride);
			}
		}).catch(e => console.warn('No help in the bends: it could not be fetched', e));
	}

	/** How deep a circle is in the vehicles around the one that is driven, or was until now */
	public getObstacleDepth(x: number, z: number, radius: number): number {
		return this.obstacles.reduce((sum, other) => sum + Math.max(0, radius + other.radius - Math.hypot(other.x - x, other.z - z)), 0);
	}

	/** Beside the road a motorcycle holds less, and it is felt (#1335) */
	private feelGround({pose, spec}: Owned): void {
		if (spec.offRoad === undefined) {
			return;
		}

		// a bridge is road too
		this.ride.isOffRoad = !this.systemManager.getSystem(StreetSystem).isOnRoad(pose.x, pose.z) &&
			this.systemManager.getSystem(ControlsSystem).collision.getDeckHeight(pose.x, pose.z, this.getHeight(pose, pose.x, pose.z)) === null;

		if (this.ride.isOffRoad && Math.abs(pose.speed) > RumbleSpeed) {
			this.systemManager.getSystem(ControlsSystem).jolt(Rumble);
		}
	}

	private show(effect: DriveEffect): void {
		if (this.effects.length < MaxEffects) {
			this.effects.push(effect);
		}
	}

	/** What a frame of driving did: knocks, scrapes, slides (#529) */
	private feel(owned: Owned, input: DriveInput, hit: number, seconds: number): void {
		const {pose, spec} = owned;
		const {scale} = this.ride;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const under = this.getHeight(pose, pose.x, pose.z);
		const getHeight = (x: number, z: number): number => this.systemManager.getSystem(ControlsSystem).collision
			.getWheelHeight(x, z, under, heights.getHeightGlobalInterpolated(x, z, true) ?? 0);
		const [sin, cos] = [Math.sin(pose.heading), Math.cos(pose.heading)];
		const {slide = 0} = pose;
		const [vx, vz] = [sin * pose.speed + cos * slide, cos * pose.speed - sin * slide];
		const fast = Math.hypot(vx, vz);
		this.hitWait -= seconds;

		if (pose.hit && (hit > GrazeHit || fast > 4)) {
			const [x, z] = getVehiclePoint(pose, pose.hit.left, pose.hit.forward, scale);
			const at = {x, z, y: getHeight(x, z) + 0.55 * scale, scale};
			const isGraze = hit <= GrazeHit;
			const isHeavy = hit >= HeavyHit;

			// they fly off along the wall and away from it
			this.show({...at, kind: 'sparks', count: isGraze ? 3 : isHeavy ? 30 : 16, vx: vx * 0.6 + pose.hit.x * 2, vz: vz * 0.6 + pose.hit.z * 2});

			if (isHeavy) {
				this.show({...at, kind: 'chips', count: 22, vx: vx - pose.hit.x * hit * 0.8, vz: vz - pose.hit.z * hit * 0.8});
				this.pace.hit(hit);
			}

			if (this.hitWait <= 0) {
				this.hitWait = isGraze ? 0.55 : 0.6;

				if (!isThrown(spec, hit)) {
					this.watcher?.bump(false);
				}

				if (isGraze) {
					this.sounds.shot('crash_guardrail', 0, 0.3 + Math.min(0.3, fast * 0.02), 1.25 + Math.random() * 0.25);
				} else {
					this.sounds.shot(isHeavy ? 'crash_heavy' : 'crash_guardrail');
					this.sounds.buzz('crash');
				}
			}

			if (isThrown(spec, hit)) {
				this.watcher?.bump(true);
				owned.tip = {share: 0, side: slide > 0 ? -1 : 1, vx, vz, canLie: this.createSlide(owned)};
				this.sounds.slide(false);
				this.systemManager.getSystem(ControlsSystem).throwOff(getThrow(pose, hit), hit);

				return;
			}
		}

		this.leaveMarks(owned, input, getHeight);
	}

	private leaveMarks({pose, spec}: Owned, input: DriveInput, getHeight: (x: number, z: number) => number): void {
		const {scale} = this.ride;
		const isSliding = Math.abs(pose.slide ?? 0) > MarkSlide || input.handbrake && Math.abs(pose.speed) > 4;

		this.sounds.slide(isSliding);

		if (!isSliding) {
			this.isMarking = false;

			return;
		}

		if (this.isMarking && Math.hypot(pose.x - this.lastMark.x, pose.z - this.lastMark.z) < 0.35 * scale) {
			return;
		}

		Object.assign(this.lastMark, {x: pose.x, z: pose.z});
		const sides = spec.lean > 0 ? [0] : [spec.width * 0.41, -spec.width * 0.41];

		sides.forEach((left, wheel) => {
			const [x, z] = getVehiclePoint(pose, left, -spec.length * 0.3, scale);
			const at = {x, z, y: getHeight(x, z), scale};

			this.show({
				...at, kind: 'mark', wheel, isNew: !this.isMarking, width: spec.lean > 0 ? 0.1 : 0.19,
				heading: pose.heading + Math.atan2(pose.slide ?? 0, Math.max(0.1, Math.abs(pose.speed)))
			});
			this.show({...at, kind: 'smoke'});
		});
		this.isMarking = true;
	}

	/** Cones and flower pots in front go flying before they can be in the way */
	private knockLightThings(seconds: number): void {
		const {pose, spec} = this.current;
		const {scale} = this.ride;
		const speed = Math.hypot(pose.speed, pose.slide ?? 0);

		if (speed < KnockSpeed) {
			return;
		}

		const size = MathUtils.getTileSizeInMeters(16);
		// where it will be by the next frame
		const reach = LightReach + speed * Math.min(0.1, seconds) * 1.5;
		const rough = (spec.length / 2 + reach) * scale;
		const way = pose.heading + Math.atan2(pose.slide ?? 0, pose.speed);

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			const [localX, localZ] = [pose.x - tile.position.x, pose.z - tile.position.z];

			if (localX < -rough || localZ < -rough || localX > size + rough || localZ > size + rough) {
				continue;
			}

			for (const name of LightThings) {
				const raw = tile.instanceBuffers.get(name)?.rawLOD0;

				for (let i = 0; raw && i < raw.length; i += 5) {
					if (raw[i + 3] === 0 || Math.abs(raw[i] - localX) > rough || Math.abs(raw[i + 2] - localZ) > rough) {
						continue;
					}

					const [x, y, z] = [raw[i] + tile.position.x, raw[i + 1], raw[i + 2] + tile.position.z];

					if (getDistanceToVehicle(pose, spec, x, z, scale) > reach) {
						continue;
					}

					this.show({kind: 'knocked', name, x, y, z, scale, way: way + (Math.random() - 0.5) * 0.7, speed, heading: raw[i + 4], size: raw[i + 3]});
					this.taken.add(getThingKey(name, x, z));
					tile.setInstanceScale(name, i, 0);
					this.systemManager.getSystem(ControlsSystem).playFight(['thud']);
				}
			}
		}
	}

	/** A scooter without its rider slides on and falls over */
	private tipOver(seconds: number): void {
		for (const {tip, pose} of this.owned) {
			if (!tip) {
				continue;
			}

			stepFallen(pose, tip, seconds, getScale(pose.x, pose.z), tip.canLie);
		}
	}

	/** Where one that lost its rider may slide: not into rails, trunks and walls, not down the slope beside the road (#1401) */
	private createSlide({pose, spec}: Owned): (x: number, z: number) => boolean {
		const {collision} = this.systemManager.getSystem(ControlsSystem);
		const street = this.systemManager.getSystem(StreetSystem);
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const scale = getScale(pose.x, pose.z);
		const under = this.getHeight(pose, pose.x, pose.z);
		const height = (x: number, z: number): number | null => {
			const land = heights.getHeightGlobalInterpolated(x, z, true);

			return land === null ? null : collision.getDeckHeight(x, z, under) ?? land;
		};

		return createSlideRule({
			scale, height,
			depth: (x, z) => getFootprint({x, z, heading: pose.heading}, spec, scale).reduce((sum, one) => {
				const pushed = collision.push(one.x, one.z, height(one.x, one.z) ?? under, one.radius);

				return sum + Math.hypot(pushed.x - one.x, pushed.z - one.z) + this.getObstacleDepth(one.x, one.z, one.radius);
			}, 0),
			isWater: (x, z) => collision.isDeep(x, z) && collision.getDeckHeight(x, z, under) === null,
			offRoad: (x, z) => getOffRoad(street.nearLanes, x, z, scale)
		}, pose.x, pose.z);
	}

	private getOut(): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {state, spec, scale} = this.ride;
		const under = this.getHeight(state, state.x, state.z);
		const spot = getExitSpot(state, spec, BodyRadius, scale, (x, z) => {
			const land = heights.getHeightGlobalInterpolated(x, z, true);
			const deck = controls.collision.getDeckHeight(x, z, under);
			const ground = land === null ? null : deck ?? land;

			if (ground === null || deck === null && controls.collision.isDeep(x, z) || controls.collision.isIndoors(x, z, ground) || this.ride.depth(x, z, BodyRadius * scale) > 0) {
				return false;
			}

			const pushed = controls.collision.push(x, z, ground, BodyRadius * scale);

			return Math.hypot(pushed.x - x, pushed.z - z) < 0.01;
		});

		// boxed in all round: out where one sits, and the walls push from there
		controls.getOut(...(spot ?? [state.x, state.z] as [number, number]));
		this.sounds.slide(false);
		this.sounds.stop(true);
		this.current = null;
	}

	/** ?debug: into a car or onto a motorcycle on the nearest road, the way one looks, or where one stands */
	public driveNow(type: RideKind = 'car'): void {
		if (!this.current) {
			this.asked = {type, wait: RoadWait};
		}
	}

	private startAsked(seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (!this.asked || this.current || controls.walkState !== 'walking') {
			return;
		}

		const {x, z} = controls.personPosition;
		const facing = Math.PI / 2 - controls.walkYaw;
		const road = startOnRoad(this.systemManager.getSystem(StreetSystem).nearLanes, x, z, getScale(x, z), facing);
		this.asked.wait -= seconds;

		if (!road && this.asked.wait > 0) {
			return;
		}

		const {type} = this.asked;
		this.asked = null;
		this.forgetMine();
		this.getIn(this.leave(type, road ?? {x, z, heading: facing}, 0));
	}

	/** The one from before is not needed any more: there is another */
	private forgetMine(): void {
		if (this.mine && this.mine !== this.current) {
			this.owned.splice(this.owned.indexOf(this.mine), 1);
			this.mine = null;
		}
	}

	/** Where the ways of playing without a save of their own have it: the survival game keeps it in its save */
	private keepMine(): void {
		const {mode} = Menu;

		if (!this.isRestored || !this.mine || mode !== 'relax' && mode !== 'infect') {
			return;
		}

		try {
			getGameStorage().setItem(getRideKey(mode), JSON.stringify(keepRide(this.mine.vehicle, this.mine.pose)));
		} catch (e) {
			// storage is full or not allowed: it is gone with the page, as it was before
		}
	}

	/** Once, as soon as one stands there: the vehicle of the last visit, unless it is too far off to walk to */
	private restoreMine(x: number, z: number): void {
		const {mode} = Menu;

		if (this.isRestored) {
			return;
		}

		this.isRestored = true;

		if (mode === 'relax') {
			const type = askedKind(location.search);
			this.asked = type && {type, wait: RoadWait};
		}

		if (mode !== 'relax' && mode !== 'infect') {
			return;
		}

		try {
			const storage = getGameStorage();
			// a hunt that begins anew has nothing left behind
			const kept = mode === 'infect' && !storage.getItem(HuntKey) ? null : parseRide(storage.getItem(getRideKey(mode)));

			if (kept && Math.hypot(kept.x - x, kept.z - z) < OwnRide.findTo * getScale(x, z)) {
				const vehicle = createKept(kept);

				this.mine = this.keep(vehicle, kept, getVehicleSpec(vehicle.type, vehicle.kind));
			} else {
				storage.removeItem(getRideKey(mode));
			}
		} catch (e) {
			console.warn('The vehicle cannot be kept in this browser', e);
		}
	}

	/** Room for a vehicle that comes: on loaded, dry ground, clear of walls and of everybody else's */
	private isRoomFor(pose: Pose, spec: VehicleSpec, scale: number): boolean {
		const {collision} = this.systemManager.getSystem(ControlsSystem);
		const ground = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(pose.x, pose.z, true);

		if (ground === null || !collision.isLoaded(pose.x, pose.z) || collision.isDeep(pose.x, pose.z)) {
			return false;
		}

		const own = getFootprint(pose, spec, scale);

		if (own.some(({x, z, radius}) => {
			const pushed = collision.push(x, z, ground, radius);

			return Math.hypot(pushed.x - x, pushed.z - z) > 0.01;
		})) {
			return false;
		}

		for (const other of this.getAround(pose.x, pose.z, scale)) {
			if (other.pose !== this.mine?.pose && getFootprint(other.pose, other.spec, scale).some(({x, z, radius}) =>
				own.some(one => Math.hypot(one.x - x, one.z - z) < one.radius + radius + CallGap * scale))) {
				return false;
			}
		}

		return true;
	}

	/** Near enough that another call is for another kind */
	private isBesideMine(x: number, z: number): boolean {
		return this.mine !== null && !this.isMineSunk &&
			Math.hypot(this.mine.pose.x - x, this.mine.pose.z - z) < Beside * getScale(x, z);
	}

	/** It comes to the nearest road, upright, along it: the last one driven, or beside that one the next kind */
	private call(): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		if (this.callWait > 0 || this.current || this.asked || !canCall(Menu.mode, isDebugMode)) {
			return;
		}

		if (this.watcher && !this.watcher.mayCall()) {
			this.callWait = 0.3;

			return;
		}

		const {x, z} = controls.personPosition;
		const scale = getScale(x, z);
		const {mine} = this;
		const isNew = !mine || this.isBesideMine(x, z);
		const kind = mine ? isNew ? nextKind(mine.vehicle.type) : mine.vehicle.type : OwnRide.kinds[0];
		const vehicle = isNew ? kind === 'car' ? createOwnCar(0) : kind === 'moto' ? createMoto() : createScooter() : mine.vehicle;
		const spec = isNew ? getVehicleSpec(vehicle.type, vehicle.kind) : mine.spec;
		const place = findRoadside(this.systemManager.getSystem(StreetSystem).nearLanes, x, z, scale, Math.PI / 2 - controls.walkYaw, spec.width,
			pose => this.isRoomFor(pose, spec, scale));

		if (!place) {
			this.finder.say('附近沒有路，走近馬路再叫車');

			return;
		}

		this.callWait = OwnRide.rest;
		this.forgetMine();
		// a new pose: what it stood on before, a bridge or the ground, is forgotten with the old one
		this.mine = this.keep(vehicle, place, spec);
		this.isMineSunk = false;
		this.keepMine();
		this.finder.say(`${RideNames[kind]}來了`);
	}

	/** The button for calling, and the way to the vehicle one is not in */
	private updateMine(seconds: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const people = this.systemManager.getSystem(PeopleSystem);
		const isOnFoot = !Menu.open && !this.current && !this.aboard && controls.walkState === 'walking';
		// nothing comes while a picture is taken (#1405)
		const isFree = isOnFoot && !controls.thrown && !controls.isSwimming && !document.documentElement.classList.contains('photo-on');
		const isCalling = canCall(Menu.mode, isDebugMode);
		const {x, z} = controls.personPosition;
		const scale = getScale(x, z);
		const name = isFree && !this.asked ? this.isBesideMine(x, z) ? `換成${RideNames[nextKind(this.mine.vehicle.type)]}` : '叫車' : null;

		this.callWait -= seconds;
		this.keepWait -= seconds;

		if (this.keepWait <= 0) {
			this.keepWait = KeepEvery;
			this.keepMine();
		}

		// B is somebody else's where no vehicle can be called, and buys medicine at a shop (?debug)
		if (isCalling && !people.isAtShop) {
			getActionDock().show('B', name, () => this.call());
			getActionDock().rest('B', this.callWait > 0);
		}

		if (controls.walkState === 'walking' && !Menu.open) {
			addTrack(x, z, scale);
		}

		const lost = this.mine && !this.isMineSunk ? {...this.mine.pose, kind: this.mine.vehicle.type} : this.mine ? null : people.left;
		setOwnSpot(lost && {x: lost.x, z: lost.z}, this.current !== null || this.aboard !== null);

		const pointer = isOnFoot && lost ? pointTo({x, z, yaw: controls.walkYaw}, lost, scale) : null;

		// on the island of the temples: to another place (#1194)
		const go = isOnFoot && Menu.mode === 'relax' ? getActionDock().getLabel('G') : null;

		this.finder ??= new FindRide();
		this.finder.show(lost ? RideNames[lost.kind] : '', pointer,
			// one that has just come is marked however near
			isOnFoot && lost && (pointer || this.finder.isSaying) ? this.project(lost.x, lost.z, scale) : null,
			isHudHidden ? [isCalling && name && `B ${name}`, go && `G ${go}`].filter(Boolean) : [], seconds);
	}

	/** Where the top of the vehicle is in the picture, pixels; null behind the eyes */
	public project(x: number, z: number, scale: number, up: number = 1.5): {x: number; y: number} | null {
		const ground = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);
		const {camera, wrapper} = this.systemManager.getSystem(SceneSystem).objects;

		if (ground === null) {
			return null;
		}

		const at = Vec3.project(new Vec3(x + wrapper.position.x, ground + up * scale, z + wrapper.position.z), camera);

		return at.z > 1 ? null : {x: (at.x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - at.y * 0.5) * window.innerHeight};
	}

	/** In the saddle of a new one there; the last one goes (#1442) */
	public putOnNew(type: RideKind, pose: Pose): Owned {
		if (this.current) {
			this.sounds.slide(false);
			this.sounds.stop(false);
			this.current = null;
		}

		this.forgetMine();

		const owned = this.leave(type, pose, 0);

		this.getIn(owned);

		return owned;
	}

	/** No traffic within so many metres, nor what was left behind on the road there */
	public clearRoad(x: number, z: number, reach: number): void {
		const street = this.systemManager.getSystem(StreetSystem);
		const scale = getScale(x, z);

		for (const lane of street.nearTraffic) {
			const isNear = (vehicle: Vehicle): boolean => {
				const at = (vehicle.type === 'car' ? placeCar : place)(lane, vehicle, scale, !street.isTraffic);

				return Math.hypot(at.x - x, at.z - z) < reach * scale;
			};

			if (lane.vehicles.some(isNear)) {
				lane.vehicles = lane.vehicles.filter(vehicle => !isNear(vehicle));
			}
		}
	}

	/** The ground there has come, and the roads */
	public isGroundAt(x: number, z: number): boolean {
		return this.systemManager.getSystem(ControlsSystem).collision.isLoaded(x, z) && this.systemManager.getSystem(StreetSystem).nearLanes.length > 0 &&
			this.systemManager.getSystem(TerrainSystem).terrainHeightProvider.getHeightGlobalInterpolated(x, z, true) !== null;
	}

	/** More than `by` metres beside the carriageway. A bridge is road too */
	public isBesideRoad({pose}: Owned, by: number): boolean {
		return Boolean(this.ride?.isOffRoad) && getOffRoad(this.systemManager.getSystem(StreetSystem).nearLanes, pose.x, pose.z, this.ride.scale) > by;
	}

	/** Lies in deep water: it does not start again */
	public isSunk(owned: Owned): boolean {
		return this.isInWater(owned);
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

	/** Before a bend, and nowhere else */
	private updateSign(): void {
		if (this.guide) {
			this.guide.level = getRideHelpLevel();
		}

		const view = this.current && this.guide && !this.ride.isStalled && !Menu.open ? this.guide.sign : null;

		if (view || this.bendSign) {
			this.bendSign ??= new BendSign();
			this.bendSign.show(view);
		}
	}

	/** That the help is on, and how to stop it (#1554) */
	private updateHint(seconds: number): void {
		if (!this.current || !this.guide) {
			this.rideHint?.rest();

			return;
		}

		this.rideHint ??= new RideHint();
		this.rideHint.show(!this.ride.isStalled && !Menu.open && !document.documentElement.classList.contains('photo-on'), seconds);
	}

	private updateReadout(): void {
		// the panels hide what is only for walking
		document.body.classList.toggle('riding', this.current !== null || this.aboard !== null);

		if (!this.current && !this.aboard) {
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

		const hint = window.matchMedia('(pointer: coarse)').matches ? '左邊拖＝開' :
			this.current?.vehicle.type === 'moto' ? 'W S A D 開，S 煞車，空白甩尾' : 'W S A D 開，空白煞車';
		const text = this.aboard ? this.train.words :
			this.ride.isStalled ? '泡水熄火了，下車吧' : `${Math.round(Math.abs(this.current.pose.speed) * 3.6)} km/h　${hint}`;

		this.readout.hidden = false;
		// phones leave this line out where their own row says the same: not to one who only sits there
		this.readout.dataset.ride = this.aboard?.seat ? 'seat' : '';

		if (this.readout.textContent !== text) {
			this.readout.textContent = text;
		}
	}

	private getOffTrain(): void {
		const spot = this.train.exit();

		if (spot) {
			this.systemManager.getSystem(ControlsSystem).getOut(spot.x, spot.z);
			this.aboard = null;
		}
	}

	/** Aboard the train there is only getting off. True while aboard */
	private updateAboard(): boolean {
		const controls = this.systemManager.getSystem(ControlsSystem);

		// flown off or jumped elsewhere: the train stays where it is
		if (this.aboard && controls.ride !== this.aboard) {
			this.aboard = null;
		}

		getActionDock().show('V', this.aboard?.seat?.other() ?? null, () => controls.toggleThirdPerson());

		if (!this.aboard) {
			return false;
		}

		const {x, z} = this.aboard.state;
		offerInteraction('ride', this.train.canLeave ? {label: '下車', x, z, run: (): void => this.getOffTrain()} : null,
			{x, z, yaw: controls.walkYaw});

		return true;
	}

	public update(deltaTime: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);

		// Flying off or jumping elsewhere leaves the vehicle where it is
		if (this.current && controls.ride !== this.ride) {
			this.current = null;
			this.sounds.slide(false);
			this.sounds.stop(false);
		}

		this.restoreWait -= deltaTime || 0;

		if (this.restoreWait <= 0) {
			this.restoreWait = RestoreEvery;
			this.takeAwayAgain();

			if (controls.collision && this.mine && this.mine !== this.current) {
				this.isMineSunk = this.isInWater(this.mine);
			}
		}

		this.updateReadout();
		this.updateSign();
		this.updateHint(deltaTime || 0);
		this.tipOver(deltaTime || 0);
		this.radio.update(this.current !== null && !Menu.open && controls.strain !== null, controls.strain?.chased ?? false);

		// Made with the camera, in the first update of the controls
		if (!controls.collision) {
			return;
		}

		if (controls.walkState === 'walking' && !Menu.open) {
			this.restoreMine(controls.personPosition.x, controls.personPosition.z);
		}

		this.updateMine(deltaTime || 0);

		if (this.updateAboard()) {
			return;
		}

		this.startAsked(deltaTime || 0);

		if (this.current) {
			this.current.vehicle.s = this.current.pose.run;

			if (!this.ride.isStalled && this.isInWater(this.current)) {
				this.ride.isStalled = true;
				this.sounds.slide(false);
				this.sounds.stop(true);
			}

			this.findObstacles();
			this.knockLightThings(deltaTime || 0);
			const {x, z} = this.current.pose;
			// there is nothing else to do from a seat
			if (!this.watcher?.move) {
				offerInteraction('ride', {label: '下車', x, z, isAside: true, run: (): void => this.getOut()}, {x, z, yaw: controls.walkYaw});
			}

			return;
		}

		let found: Candidate = null;

		if (controls.walkState === 'walking' && !controls.thrown) {
			const {x, z} = controls.personPosition;
			const scale = getScale(x, z);

			found = findVehicle(this.getAround(x, z, scale), x, z, Reach, scale);
		}

		const me = controls.personPosition;
		const boarding = controls.walkState === 'walking' && !controls.thrown ?
			this.train?.board(me.x, me.z, controls.feetHeight) ?? null : null;
		offerInteraction('ride', boarding ? {
			label: '上車', x: me.x, z: me.z, run: (): void => {
				this.aboard = boarding;
				controls.getIn(boarding);
			}
		} : found && {
			label: found.spec.lean > 0 ? '騎車' : '上車', x: found.pose.x, z: found.pose.z, run: (): void => this.getIn(found.take())
		}, {x: me.x, z: me.z, yaw: controls.walkYaw});
	}
}
