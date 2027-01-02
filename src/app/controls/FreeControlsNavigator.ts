import {canFly} from "../firstVersion";
import {pickMode} from "~/app/three/pickMode";
import ControlsNavigator from "./ControlsNavigator";
import Vec3 from "~/lib/math/Vec3";
import Config from "../Config";
import MathUtils from "~/lib/math/MathUtils";
import {advance, finish} from "~/lib/steps";
import {ControlsState} from "../systems/ControlsSystem";
import PerspectiveCamera from "~/lib/core/PerspectiveCamera";
import TerrainHeightProvider from "~/app/terrain/TerrainHeightProvider";
import WalkCollision from "~/app/controls/WalkCollision";
import HeadBob from "~/app/controls/HeadBob";
import Breath from "~/app/controls/breath";
import {getAimSway, getAimTurn, getAimWalk, getAimZoom} from "~/lib/game/aim";
import type {Aim, Lens} from "~/app/photo/lens";
import getWalkFov, {FightPushFov, getRunFov, stepFightFov} from "~/app/controls/walkFov";
import {locksRun} from "~/lib/game/phoneControls";
import StickRing from "~/app/controls/stickRing";
import {Tuning} from "../../lib/game/tuning";
import getWalkNearPlane from "~/app/controls/walkNearPlane";
import {isIslandShown} from "~/lib/scenery/island";
import {SceneryStart} from "~/lib/scenery/start";
import {StandPitch, getBoom, BoomIndoors, BoomOutdoors, stepViewBlend, stepSwitchedPitch, easeViewBlend, limitPitch, MaxBoomPitch} from "~/app/controls/thirdPerson";
import WallSight, {getRoomBehind, SightReach} from "~/app/controls/wallSight";
import GardenWalls from "~/app/controls/gardenWalls";
import getOpenYaw from "~/app/controls/openYaw";
import getStickVector from "~/app/controls/stickVector";
import stepFloorLift from "~/app/controls/floorLift";
import stepEyeHeight, {StandingEyeHeight} from "~/app/controls/crouch";
import getWalkSpeed, {getKeyTurnSpeed, getWalkRate, RunSpeed, WalkSpeed} from "~/app/controls/walkSpeed";
import {
	createDriveCamera, Depth, DriveCamera, DriveInput, DriveState, getChaseCamera, getDriveInput, getDriverEye, getForwardYaw, getVehiclePoint,
	stepDrive, stepDriveCamera, VehicleSpec
} from "~/app/vehicles/drive";
import {Framing, getGroundSpec, getLaunchSpec, getSlideInput, isMotorcycle, stepFraming} from "~/app/vehicles/driveFeel";
import {pressed} from '~/app/playStats';
import {Drop, Falling, startFall, stepFall} from "~/lib/game/airDrop";

const MouseSensitivity = 0.0025;
const TouchSensitivity = 0.005;
const StickRadius = 60;
const WheelSpeedFactor = 1.2;
const FastMovementFactor = 4;
const Acceleration = 8;
// Used in place of the distance to the ground when looking at the sky
const MinHashPitch = MathUtils.toRad(5);
const MaxTimeStep = 0.1;
/** Milliseconds in each frame to open the houses around: a tenth of a slow one, up to the most (#711) */
const OpenTime = 4;
const OpenTimeMost = 8;
/** And for the ground ahead: what stands on the next tile */
const PrepareTime = 2;
/** While nobody walks yet: landing, or behind the cover */
const LandingTime = 16;
/** Milliseconds a frame for the way out of a landmark whose walls came around somebody (#1459) */
const WayOutTime = 8;
const NearPlane = 2;
const FarPlane = 100000;
// Walking: how far a click may move and still be a click
// A thumb pushed this far past the stick's edge runs, as phones have no Shift
const StickRunDistance = StickRadius * 1.6;
const ClickSlop = 5;
const MaxDropDistance = 20000;
// How close to a wall the person gets, and the longest move that cannot jump through a wall
const BodyRadius = 0.4;
// Room around the third person camera
const CameraRadius = 0.2;
/** How near a wall the line from the eyes to the camera may pass, in a house */
const SightRadius = 0.07;
/** How fast the camera goes down behind somebody who starts up the stairs, per second */
const ClimbRate = 4;
// Waking up at home: a moment for the houses around to be opened, then farther places are tried
const HomeSettleWait = 0.5;
// Given up and stood outdoors after this long of looking (seconds) and this many tries: one slow frame is not a search.
// MaxHomeMapWait is for a map that never comes
const MaxHomeSearch = 8;
const MinHomeTries = 20;
const MaxHomeMapWait = 90;
// every 40 m out to 80 m, nearest first: a house is opened within 25 m of each of these
const HomeSearch = [-2, -1, 0, 1, 2].flatMap(i => [-2, -1, 0, 1, 2].map(j => [i * 40, j * 40]))
	.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
const HomeRadius = 120;
/** For the furniture and the door to be drawn before the cover is lifted */
const CoverLinger = 1;
const MaxWalkStep = 0.25;
// Going straight to a place: where the camera waits for the map to load, and for how long at most (seconds)
const LandingPitch = MathUtils.toRad(60);
const LandingDistance = 150;
/** How much farther down one looks at the start of a fall from the air */
const FallPitch = MathUtils.toRad(45);
const MaxLandingWait = 15;
// Height and pitch after leaving the street, so that the way around can be seen
const LeaveHeight = 60;
const LeavePitch = MathUtils.toRad(30);

export type WalkState = 'off' | 'placing' | 'landing' | 'walking';

/** Somebody else who moves the walking person for a while, or lets them stand higher (#770: the dead on walls and roofs) */
export interface Mover {
	/** Where the person is put in this frame, or null to walk as usual */
	move(at: {x: number; z: number; feet: number; yaw: number}, seconds: number): {x: number; z: number; feet: number} | null;
	/** A floor of its own under the feet, or null */
	floor(x: number, z: number, feet: number): number | null;
	blocks(x: number, z: number, feet: number): boolean;
	/** Is the floor at (x, z) one below the ground: a platform of a station under it (#1163) */
	isSunk?(x: number, z: number): boolean;
}

/** Water one may go into (#1032, controls/snorkel.ts): slower, the eyes against its surface instead of above the feet */
export interface Swimmer {
	/** How fast one goes now, beside walking */
	readonly pace: number;
	/** A step between two places: where it ends, or null where walking has its usual say */
	step(from: {x: number; z: number}, x: number, z: number): {x: number; z: number} | null;
	/** Once a frame: the eyes above the surface, or null on dry land */
	update(x: number, z: number, pitch: number, seconds: number, isOnFloor: boolean,
		yaw: number, keys: ReadonlySet<string>): number | null;
}

/** A seat of a vehicle one does not drive (#1283): the eyes are where it says, and the look stays as it was turned */
export interface Seat {
	/** The eyes, and the heading the look turns with. Map units */
	at(): {x: number; y: number; z: number; heading: number};
	/** Radians to the left of that heading one looks at first */
	turn(): number;
	/** Over to the other view */
	change(): void;
	/** What the other view is called */
	other(): string;
	/** Meters ahead of the eyes where the vehicle's own lamp begins, past the glass; 0 where nothing is lit from the seat (#1327) */
	lamp(): number;
}

/** A vehicle being driven */
export interface Ride {
	/** Told after every frame of driving; `hit` is the speed something was run into with, m/s, or 0 */
	onDrive?: (input: DriveInput, hit: number, seconds: number) => void;
	state: DriveState;
	spec: VehicleSpec;
	/** Units of the world in a meter */
	scale: number;
	/** Other vehicles in the way. Walls are asked for here */
	depth: Depth;
	/** The engine is full of water (#699): it rolls out, and there is nothing left but to get out */
	isStalled?: boolean;
	/** Its wheels are beside the road (#1335) */
	isOffRoad?: boolean;
	/** What the rider is helped with (#1408): takes what the player asks for, gives what is done. Before every step */
	help?: (input: DriveInput, seconds: number) => DriveInput;
	/** Where the camera behind may be instead of (x, z): over the road, not in the bushes beside it (#1408) */
	keepCamera?: (x: number, z: number) => [number, number];
	/** Goes its own way in the place of partmoor's `drive`: a train on its rails (#1163). It changes `state` */
	move?: (input: DriveInput, seconds: number) => void;
	/** With `move`: the height of what it stands on, in the place of the ground */
	height?: () => number;
	/** The floor one gets out onto at (x, z), or null for the ground: a platform */
	exitFloor?: (x: number, z: number) => number | null;
	/** With `move`: one is carried and has nothing to drive with */
	seat?: Seat;
}

// The camera comes back behind the vehicle this long after it was last turned, and this fast
const LookBackDelay = 1.5;
const LookBackRate = 3;
/** 估：how fast water stops a vehicle, 1/s */
const WaterDrag = 3;
const RidePitch = MathUtils.toRad(12);
/** Through one's own eyes the picture gets wider by this share of what it does from behind, and upright phones see tall already */
const OwnEyesWide = 0.5;
const UprightWide = 0.4;

/** Somebody thrown off their scooter (#529). PeopleSystem moves the body, the camera follows */
export interface Thrown {
	/** Where the body is: `y` is the ground under it, `hips` the height of its middle */
	x: number;
	y: number;
	z: number;
	hips: number;
	/** The way it faced, as atan2(dx, dz) */
	turn: number;
	/** Metres per second */
	push: {x: number; y: number; z: number};
	/** How hard it was, metres per second */
	hit: number;
	scale: number;
	/** Seconds since */
	time: number;
	/** Somebody works out how the body falls and calls `standUp`; without that one stands after a moment */
	isHandled: boolean;
}

const ThrownAtMost = 2;
/** The camera while one tumbles, metres from the body */
const ThrownCamera = {back: 4.6, up: 0.15};
/** It looks down this steeply at most, and keeps this far above the ground, metres */
const ThrownPitch = MathUtils.toRad(72);
/** Where else it may be when something is in the way there: turned round the body and up, radians. Looked for every so many seconds */
const ThrownWays = [0, 0.6, -0.6, 1.2, -1.2, 2.2, -2.2].flatMap(yaw => [0, 0.35, 0.7, 1.05].map(pitch => ({yaw, pitch})));
const ThrownLook = 0.25;
const ThrownFloor = 0.5;
/** And from the body */
const ThrownLeast = 2.8;
const MovementKeys: string[] = [
	'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'Space', 'ShiftLeft', 'ShiftRight',
	'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'
];

/** 估：拇指橫向甩這麼多像素才算閃身；電腦連按兩下同一個方向鍵的間隔，毫秒 */
const FlickDistance = 35;
const DoubleTap = 280;

interface TouchPoint {
	/** When it came down, the event's own time: a slow frame must not turn a flick into a walk */
	at?: number;
	id: number;
	startX: number;
	startY: number;
	x: number;
	y: number;
}

/** Flight like in Army at the Walls: look with the mouse, fly where you look, scroll to change the speed */
export default class FreeControlsNavigator extends ControlsNavigator {
	private readonly terrainHeightProvider: TerrainHeightProvider;
	private readonly camera: PerspectiveCamera;
	private readonly pressedKeys: Set<string> = new Set();
	private readonly velocity: Vec3 = new Vec3();
	private isDragging: boolean = false;
	private stickTouch: TouchPoint = null;
	private lookTouch: TouchPoint = null;
	/** Where the thumb let go far ahead: the run goes on until the next touch there */
	private lockedStick: TouchPoint = null;
	/** A phone's pedals and arrows while driving: the whole picture then only turns the view */
	public pads: DriveInput = null;
	private readonly stickRing: StickRing = new StickRing(StickRadius, StickRunDistance);
	private needsGroundHeight: boolean = false;
	private readonly headBob: HeadBob = new HeadBob();
	private readonly breath: Breath = new Breath();
	/** Above the feet, lower while crouching */
	private eyeHeight: number = StandingEyeHeight;
	/** How far the feet are above the ground, on the floor of an opened house */
	private floorLift: number = 0;
	/** Set by the on-screen button: phones have no key to hold */
	public isCrouchToggled: boolean = false;
	public mover: Mover = null;
	public swimmer: Swimmer = null;
	/** What photo mode (#1405) looks through while it is up */
	public lens: Lens = null;
	/** Whether the view was from behind when going into the water: it is from one's own eyes in there */
	private wasThirdPerson: boolean = null;
	/** Share of the usual speed on foot: the dead are slow (#728) */
	public pace: number = 1;
	/** 0 at the hip, 1 along the sights: the view is nearer, turning and walking are slower */
	public aim: number = 0;
	private isAimSwitched: boolean = false;
	/** Added to the eyes only while drawing the steps: taken off before the next move */
	private bobOffset: number = 0;
	/** Extra width of the view while running, in degrees */
	private runFov: number = 0;
	/** A swing pushes the view in a little, then lets go: fighting never switches the view (#377) */
	private fightFov: number = 0;
	/** A foot of the walking person came down in this frame: the footstep is heard then */
	public isFootfall: boolean = false;
	private readonly isMotionReduced: boolean = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	public pitch: number = MathUtils.toRad(45);
	/** The dead have hold (#543): one looks about, but goes nowhere */
	public isHeld: boolean = false;
	/** Through a telescope (#1194): how many times nearer it all is, and as many times slower the eye goes over it */
	public magnified: number = 1;
	public yaw: number = 0;
	/** The little person: 'placing' waits for a click on the ground, 'walking' stands there at eye height */
	public walkState: WalkState = 'off';
	private landing: {
		/** Comes down from the air once standing (#904) */
		isFromSky?: boolean;
		x: number; z: number; waited: number; atHome: boolean; maxWait: number; ready: number; tries: number; isChecking?: boolean; giveUpAfter?: number;
		/** Looks for a place to stand */
		search?: Generator<void, {x: number; z: number} | null>;
	} = null;
	/** Whether the last landing somebody waited for was given up, as the ground never came */
	public isGroundMissing: boolean = false;
	/** Coming down from the air (#904), or null. Its height is on top of `camera.position.y` between frames */
	private falling: Falling = null;
	private fallShown: number = 0;
	/** Told once when the landing is over: whether the person stands there */
	private onLanded: (isStanding: boolean) => void = null;
	/** Water around the landing by the raw map, for the tiles that are not loaded yet */
	private isLandingWater: (x: number, z: number) => boolean = null;
	/** Seen from behind the shoulder; V looks through the person's own eyes */
	public isThirdPerson: boolean = true;
	/** From the person's eyes to the camera, taken off before the next move like the bob */
	private readonly boom: Vec3 = new Vec3();
	private boomDistance: number = 0;
	/** How far over to the right the camera is in a house. Null outside */
	private boomSide: number | null = null;
	/** Over the garden wall in front (#950). Only the camera is raised and turned, `pitch` stays what the player chose */
	private readonly wallSight: WallSight = new WallSight();
	/** How steep the steps ahead are, eased: the camera must not jump at the foot of the stairs */
	private climb: number = 0;
	/** 1 behind the shoulder, 0 through the eyes; glides over ViewSwitchSeconds when the view switches */
	private viewBlend: number = 1;
	/** Hides the loading world until the person stands at home */
	private cover: HTMLElement = null;
	private coverTime: number = 0;
	private readonly pressPoint: {x: number; y: number} = {x: 0, y: 0};
	public speed: number = Config.FlightDefaultSpeed;
	/** Set by the on-screen buttons: 1 is up, -1 is down */
	public verticalInput: number = 0;

	public constructor(
		element: HTMLElement,
		camera: PerspectiveCamera,
		terrainHeightProvider: TerrainHeightProvider,
		private readonly collision: WalkCollision,
		private readonly gardenWalls: GardenWalls
	) {
		super(element);

		this.camera = camera;
		this.terrainHeightProvider = terrainHeightProvider;

		this.addEventListeners();
	}

	private addEventListeners(): void {
		this.element.addEventListener('click', (e: MouseEvent) => this.clickEvent(e));
		this.element.addEventListener('mousedown', (e: MouseEvent) => {
			this.isDragging = this.isEnabled;
			this.pressPoint.x = e.clientX;
			this.pressPoint.y = e.clientY;
		});
		window.addEventListener('mouseup', () => this.isDragging = false);
		window.addEventListener('mousemove', (e: MouseEvent) => this.mouseMoveEvent(e));
		this.element.addEventListener('wheel', (e: WheelEvent) => this.wheelEvent(e), {passive: false});
		document.addEventListener('keydown', (e: KeyboardEvent) => this.keyDownEvent(e));
		document.addEventListener('keydown', (e: KeyboardEvent) => {
			// in the map view V tilts the camera (GroundControlsNavigator): the view of the walking is left alone (#1260)
			if (e.code === 'KeyV' && this.isEnabled && !e.repeat && !(document.activeElement instanceof HTMLInputElement)) {
				if (this.walkState === 'walking') {
					pressed('view');
				}

				// in a seat the button in the dock has this key
				if (!this.ride?.seat) {
					this.toggleThirdPerson();
				}
			}
		});
		document.addEventListener('keyup', (e: KeyboardEvent) => this.pressedKeys.delete(e.code));
		window.addEventListener('blur', () => this.releaseInput());
		this.element.addEventListener('touchstart', (e: TouchEvent) => this.touchStartEvent(e), {passive: false});
		this.element.addEventListener('touchmove', (e: TouchEvent) => this.touchMoveEvent(e), {passive: false});
		this.element.addEventListener('touchend', (e: TouchEvent) => this.touchEndEvent(e));
		this.element.addEventListener('touchcancel', (e: TouchEvent) => this.touchEndEvent(e));
	}

	public lookAtNorth(): void {
		this.yaw = 0;
	}

	/** From behind the shoulder to the person's own eyes and back */
	public toggleThirdPerson(): void {
		// Only the target flips here; addBoom glides the camera and pitch over, so fighting
		// does not jump-cut from behind the shoulder into the person's eyes
		if (this.ride?.seat) {
			this.ride.seat.change();
			this.sitDown();

			return;
		}

		this.isThirdPerson = !this.isThirdPerson;
	}

	/** The view a game begins with (#1403). At once: gliding there after having stood up would turn the level look to the sky */
	public beginView(isThirdPerson: boolean): void {
		this.isThirdPerson = isThirdPerson;
		this.viewBlend = isThirdPerson ? 1 : 0;
	}

	/** A blow was swung: push the view in a little, stay in the view the player chose */
	public pushFightFov(): void {
		if (!this.isMotionReduced) {
			this.fightFov = FightPushFov;
		}
	}

	public toggleWalk(): void {
		if (this.walkState === 'off') {
			this.walkState = 'placing';

			// A locked pointer has no place on the screen to drop the person at
			if (document.pointerLockElement === this.element) {
				document.exitPointerLock();
			}

			return;
		}

		this.endLanding(false);
		this.stopBobbing();
		this.endRide();
		this.endFall();

		if (this.walkState === 'walking') {
			this.camera.near = NearPlane;
			this.camera.updateProjectionMatrix();
		}

		this.boom.set(0, 0, 0);
		this.walkState = 'off';
		this.updateFieldOfView();
	}

	/** Back to flying from the street: up, looking a bit down */
	public rise(): void {
		this.camera.position.y += LeaveHeight;
		this.pitch = LeavePitch;
	}

	/** Stands at a place that may be far away. The person lands there when the map around it is loaded */
	public walkTo(x: number, z: number, yaw: number = 0): void {
		// going elsewhere before having landed: that one is over
		this.endLanding(true);
		this.endRide();
		this.endFall();
		this.boom.set(0, 0, 0);
		this.velocity.set(0, 0, 0);
		this.syncWithState({x, z, pitch: LandingPitch, yaw, distance: LandingDistance});
		this.landing = {x, z, waited: 0, atHome: false, maxWait: MaxLandingWait, ready: 0, tries: 0};
		this.walkState = 'landing';
	}

	/** After walkTo or walkToLink: comes back when the person stands there, or false when there was no room */
	public waitForLanding(isWater: (x: number, z: number) => boolean = null, giveUpAfter: number = null): Promise<boolean> {
		this.isLandingWater = isWater;
		this.landing.giveUpAfter = giveUpAfter;
		this.isGroundMissing = false;

		return new Promise(resolve => this.onLanded = resolve);
	}

	/** After walkTo or walkToLink: once there is ground to stand on, comes down to it from the air (#904) */
	public landFromSky(): void {
		this.landing.isFromSky = !this.isMotionReduced;
	}

	private endFall(): void {
		this.camera.position.y -= this.fallShown;
		this.fallShown = 0;
		this.falling = null;
	}

	/** Flatter in the scenery, so that the far side is seen (#1236) */
	private get arrivalPitch(): number {
		return isIslandShown() ? MathUtils.toRad(SceneryStart.pitch) : StandPitch;
	}

	/** Looks down at first and levels out; the knees give on touching the ground */
	private updateFall(seconds: number): void {
		const isDown = stepFall(this.falling, seconds);
		const share = this.falling.height / Drop.height;
		this.pitch = (this.isThirdPerson ? this.arrivalPitch : 0) + share * FallPitch;
		this.fallShown = this.falling.height;
		this.camera.position.y += this.fallShown;

		if (isDown) {
			this.falling = null;
			this.eyeHeight = StandingEyeHeight - Drop.dip;
			this.isFootfall = true;
		}
	}

	private endLanding(isStanding: boolean): void {
		const onLanded = this.onLanded;

		this.onLanded = null;
		this.isLandingWater = null;
		onLanded?.(isStanding);
	}

	/** Moves the walking person to the street at this point, at once. Stays put where there is no room */
	public stepTo(x: number, z: number): void {
		this.removeBoom();
		this.standAt(x, z);
	}

	/** Opened from an address: nothing is loaded yet, so it waits longer for the map than a walk from the sky */
	public walkToLink(x: number, z: number, yaw: number): void {
		this.walkTo(x, z, yaw);
		this.landing.maxWait = MaxHomeMapWait;
	}

	/**
	 * The vehicle the walking person drives, or null. While in one the walking keys and the thumb drive it (#309).
	 * `walkState` stays 'walking': the person is still in the street
	 */
	public ride: Ride = null;
	/** How far the camera is turned away from straight ahead */
	private rideLook: number = 0;
	private rideYaw: number = 0;
	private sinceLook: number = 0;
	private rideCamera: DriveCamera = null;
	private framing: Framing = null;
	/** Degrees the picture is wider at speed */
	private rideWide: number = 0;
	/** Lying somewhere after a crash, or null */
	public thrown: Thrown = null;

	public getIn(ride: Ride): void {
		const {state} = ride;
		this.rideHeight = this.collision.followDeck(state, state.x, state.z, this.getGroundHeight(state.x, state.z) ?? 0);
		this.stopBobbing();
		this.removeBoom();
		this.velocity.set(0, 0, 0);
		this.isCrouchToggled = false;
		this.ride = ride;
		this.rideCamera = createDriveCamera(ride.state);
		this.framing = {fast: 0, aside: 0};
		this.rideLook = 0;
		this.rideYaw = getForwardYaw(ride.state.heading);
		this.yaw = MathUtils.normalizeAngle(this.rideYaw);
		this.pitch = this.isThirdPerson ? RidePitch : 0;
		this.boomDistance = 0;

		if (ride.seat) {
			this.sitDown();
		}
	}

	/** Looks the way the seat does */
	private sitDown(): void {
		const {seat} = this.ride;

		this.rideLook = -seat.turn();
		this.rideYaw = this.yaw = MathUtils.normalizeAngle(getForwardYaw(seat.at().heading) + this.rideLook);
		this.pitch = 0;
	}

	/** Carried along, one only looks round */
	private updateSeat(deltaTime: number): void {
		const {state, seat, move} = this.ride;

		this.removeBoom();
		move({throttle: 0, steer: 0, handbrake: false}, deltaTime);
		const {x, y, z, heading} = seat.at();

		this.rideLook += MathUtils.normalizeAngle(this.yaw - this.rideYaw + Math.PI) - Math.PI;
		this.rideYaw = this.yaw = MathUtils.normalizeAngle(getForwardYaw(heading) + this.rideLook);
		this.eyeHeight = y - (this.getRideHeight(state) ?? y);
		this.camera.position.set(x, y, z);
		this.boomDistance = 0;
	}

	/** Something was run into that does not stop the vehicle (#546): 0 to 1 of the hardest shake */
	public jolt(share: number): void {
		if (this.rideCamera) {
			this.rideCamera.shock = Math.max(this.rideCamera.shock, share);
		}
	}

	/** Stands at (x, z) beside the vehicle, which stops where it is */
	public getOut(x: number, z: number): void {
		const {state} = this.ride;
		const deck = this.ride.exitFloor ? this.ride.exitFloor(x, z) : this.collision.getDeckHeight(x, z, this.rideHeight);
		this.endRide();
		this.boom.set(0, 0, 0);
		this.eyeHeight = StandingEyeHeight;
		this.floorLift = 0;
		this.camera.position.x = x;
		const land = this.getGroundHeight(x, z) ?? this.camera.position.y - StandingEyeHeight;
		// out of a car on a bridge: onto the deck, not down to what is under it (#686)
		this.floorLift = deck === null ? 0 : this.mover?.isSunk?.(x, z) ? deck - land : Math.max(0, deck - land);
		this.camera.position.y = land + this.floorLift + StandingEyeHeight;
		this.camera.position.z = z;
		this.camera.near = getWalkNearPlane(this.camera.effectiveFov, this.camera.aspect, BodyRadius);
		this.camera.updateProjectionMatrix();
		this.pitch = this.isThirdPerson ? StandPitch : 0;
		this.yaw = MathUtils.normalizeAngle(getForwardYaw(state.heading));
		this.boomDistance = 0;
	}

	private endRide(): void {
		this.thrown = null;
		this.rideWide = 0;

		if (this.ride) {
			this.ride.state.speed = 0;
			this.ride.state.slide = 0;
			this.ride = null;
		}
	}

	/** How much of the rush of speed is seen: 0 standing, 1 at full speed. Nothing for those who want little motion */
	public get rush(): number {
		return this.ride && !this.isMotionReduced ? this.framing.fast : 0;
	}

	/** Off the scooter and through the air: nothing can be done until `standUp` */
	public throwOff(push: Thrown['push'], hit: number): void {
		const {state: {x, z, heading}, scale} = this.ride;
		const y = this.getGroundHeight(x, z) ?? this.camera.position.y - this.eyeHeight;

		this.endRide();
		this.thrown = {x, y, z, hips: y + scale, turn: heading, push, hit, scale, time: 0, isHandled: false};
		this.pitch = RidePitch;
		this.viewBlend = 1;
	}

	/** On one's feet again, where the body came to lie */
	public standUp(): void {
		if (!this.thrown) {
			return;
		}

		const {x, y, z} = this.thrown;

		this.thrown = null;
		// not as steeply down as the camera may have looked at the body
		this.pitch = this.isThirdPerson ? StandPitch : 0;
		this.removeBoom();
		// walls push from there in the next step, and nobody is left in deep water
		const spot = this.getOutOfWater(x, z);
		const ground = spot.x === x && spot.z === z ? y : this.getGroundHeight(spot.x, spot.z) ?? y;
		this.camera.position.set(spot.x, ground + StandingEyeHeight, spot.z);
		this.eyeHeight = StandingEyeHeight;
		this.floorLift = 0;
		this.velocity.set(0, 0, 0);
	}

	/** The place itself, or the nearest bank when it is in deep water */
	public getOutOfWater(x: number, z: number): {x: number; z: number} {
		return this.collision.isDeep(x, z) && this.collision.getDeckHeight(x, z, this.rideHeight) === null &&
			this.collision.findOutdoors(x, z, (px, pz) => this.getGroundHeight(px, pz), BodyRadius) || {x, z};
	}

	private updateThrown(deltaTime: number): void {
		const {thrown} = this;
		const {x, y, z, hips, scale} = thrown;

		thrown.time += deltaTime;

		if (!thrown.isHandled && thrown.time > ThrownAtMost) {
			this.standUp();

			return;
		}

		this.removeBoom();
		this.eyeHeight = StandingEyeHeight;
		this.camera.position.set(x, y + this.eyeHeight, z);

		const isFirst = !this.thrownView || thrown.time <= deltaTime;
		const view = isFirst ? {yaw: this.yaw, pitch: this.pitch, camera: null, at: {x, y: hips, z}, away: ThrownWays[0], wait: 0, set: {yaw: this.yaw, pitch: this.pitch}} : this.thrownView;

		// what the mouse or the thumb turned since the last frame
		view.yaw += MathUtils.normalizeAngle(this.yaw - view.set.yaw + Math.PI) - Math.PI;
		view.pitch = MathUtils.clamp(view.pitch + this.pitch - view.set.pitch, 0, ThrownPitch);

		const isBlocked = this.isCameraBlocked(y);
		const from = (away: {yaw: number; pitch: number}, distance: number): {x: number; y: number; z: number} => {
			const [turn, by] = [view.yaw + away.yaw, Math.min(ThrownPitch, view.pitch + away.pitch)];

			return {
				x: x - Math.cos(by) * Math.cos(turn) * distance * scale, z: z - Math.cos(by) * Math.sin(turn) * distance * scale,
				y: hips + (ThrownCamera.up + Math.sin(by) * distance) * scale
			};
		};

		view.wait -= deltaTime;

		if (view.wait <= 0) {
			view.wait = ThrownLook;
			// with a tree or a bank behind the body the camera does not go into the body, but up over it or to the side (#1408)
			view.away = ThrownWays.map(away => {
				let score = Math.abs(away.yaw) * 0.6 + away.pitch * 1.2 - (away === view.away ? 0.8 : 0);

				for (let distance = ThrownCamera.back; distance > 0.8; distance -= 0.4) {
					const at = from(away, distance);

					score += isBlocked(at.x, at.y, at.z) ? 1 : 0;
				}

				return {away, score};
			}).reduce((best, one) => one.score < best.score ? one : best).away;
		}

		const camera = from(view.away, ThrownCamera.back);

		// The body jerks about, the picture does not
		const ease = 1 - Math.exp(-6 * deltaTime);
		const towards = (from: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}): {x: number; y: number; z: number} => ({
			x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease, z: from.z + (to.z - from.z) * ease
		});

		view.camera = towards(view.camera ?? camera, camera);
		view.at = towards(view.at, {x, y: hips, z});

		// going round the body it does not cut through it
		const away = Math.hypot(view.camera.x - view.at.x, view.camera.y - view.at.y, view.camera.z - view.at.z);

		for (const axis of away > 0 && away < ThrownLeast * scale ? ['x', 'y', 'z'] as const : []) {
			view.camera[axis] = view.at[axis] + (view.camera[axis] - view.at[axis]) * ThrownLeast * scale / away;
		}

		// on its way there it does not go through the ground either
		view.camera.y = Math.max(view.camera.y, (this.getGroundHeight(view.camera.x, view.camera.z) ?? y) + ThrownFloor * scale);

		// the body stays in the middle of the picture, wherever the camera had to go
		const [dx, dz] = [view.at.x - view.camera.x, view.at.z - view.camera.z];
		const flat = Math.hypot(dx, dz);

		if (flat > 0.1 * scale) {
			this.yaw = MathUtils.normalizeAngle(Math.atan2(dz, dx));
		}

		this.pitch = Math.atan2(view.camera.y - view.at.y, flat);
		view.set = {yaw: this.yaw, pitch: this.pitch};
		this.thrownView = view;
		this.boom.set(view.camera.x - x, view.camera.y - y - this.eyeHeight, view.camera.z - z);
		this.boomDistance = ThrownCamera.back;
		this.camera.position.set(view.camera.x, view.camera.y, view.camera.z);
	}

	/** While one tumbles: the way one wants to look, where the camera is and what it looks at, and what was set in the last frame */
	private thrownView: {
		yaw: number; pitch: number; camera: {x: number; y: number; z: number}; at: {x: number; y: number; z: number};
		away: {yaw: number; pitch: number}; wait: number; set: {yaw: number; pitch: number};
	} = null;

	private isCameraBlocked(ground: number): (x: number, y: number, z: number) => boolean {
		return (x, y, z) => {
			const floor = this.getGroundHeight(x, z);
			const pushed = this.collision.push(x, z, ground, CameraRadius);

			return (floor !== null && y < floor + CameraRadius) || Math.hypot(pushed.x - x, pushed.z - z) > 0.01;
		};
	}

	private getDepth(x: number, z: number, radius: number): number {
		const land = this.getGroundHeight(x, z);
		// on a bridge the walls below are passed and the parapets are not (#686)
		const ground = land === null ? null : this.collision.getDeckHeight(x, z, this.rideHeight) ?? land;

		// the map is not there yet: as good as a wall
		if (ground === null || !this.collision.isLoaded(x, z)) {
			return radius;
		}

		const pushed = this.collision.push(x, z, ground, radius);

		return Math.hypot(pushed.x - x, pushed.z - z) + this.ride.depth(x, z, radius);
	}

	/** Where the camera is in its glide: 0 in the eyes, 1 behind the shoulder */
	public get view(): number {
		return this.viewBlend;
	}

	/** The height of what the driven vehicle stands on: a deck of a bridge it came up to, or the ground (#686) */
	private rideHeight: number = 0;

	private getRideHeight(state: {x: number; z: number}): number | null {
		const land = this.getGroundHeight(state.x, state.z);

		if (land === null) {
			return null;
		}

		this.rideHeight = this.ride.height?.() ?? this.collision.followDeck(state, state.x, state.z, land);

		return this.rideHeight;
	}

	private updateRide(deltaTime: number): void {
		if (this.ride.seat) {
			this.updateSeat(deltaTime);

			return;
		}

		const {state, spec, scale} = this.ride;
		// with pedals on the screen the thumb that walked up to the car does not drive it off (#613)
		const [stickX, stickY] = this.pads ? [0, 0] : this.getStick();
		const keys = getDriveInput(this.pressedKeys, stickX, stickY);
		const driven = this.pads ? {
			throttle: MathUtils.clamp(keys.throttle + this.pads.throttle, -1, 1),
			steer: MathUtils.clamp(keys.steer + this.pads.steer, -1, 1),
			// the brake pedal locks the wheel of a car in a bend, not that of a motorcycle
			handbrake: keys.handbrake || this.pads.handbrake && !isMotorcycle(spec)
		} : keys;
		const asked = this.ride.isStalled ? {...driven, throttle: 0, handbrake: false} : driven;
		const own = isMotorcycle(spec) ? asked : getSlideInput(asked, state);
		const input = this.ride.help && !this.ride.isStalled ? this.ride.help(own, deltaTime) : own;

		if (this.ride.isStalled) {
			const left = Math.exp(-WaterDrag * deltaTime);
			state.speed *= left;
			state.slide = (state.slide ?? 0) * left;
		}


		this.removeBoom();
		const under = this.getRideHeight(state) ?? 0;
		let hit = 0;

		if (this.ride.move) {
			this.ride.move(input, deltaTime);
		} else {
			hit = stepDrive(
				state, input, getLaunchSpec(getGroundSpec(spec, this.ride.isOffRoad), state, input), deltaTime, scale, (x, z, radius) => this.getDepth(x, z, radius),
				{ground: (x, z) => this.collision.getWheelHeight(x, z, this.rideHeight, this.getGroundHeight(x, z) ?? under)}
			);
		}
		const {rideCamera, framing} = this;
		const chase = stepFraming(framing, state, spec, deltaTime);

		stepDriveCamera(rideCamera, state, spec, deltaTime);
		this.ride.onDrive?.(input, hit, deltaTime);

		// thrown off by that hit
		if (!this.ride) {
			return;
		}

		const isStill = this.isMotionReduced;
		// from the seat one looks into the bend and feels the engine (#569)
		const inSeat = !this.isThirdPerson && !isStill;
		const [shakeX, shakeY] = isStill ? [0, 0] : [rideCamera.x * scale, (rideCamera.y + (inSeat ? rideCamera.buzz : 0)) * scale];
		const share = (this.isThirdPerson ? 1 : OwnEyesWide) * (this.camera.aspect < 1 ? UprightWide : 1);
		// in quarters of a degree: every other width means new shadow maps
		this.rideWide = isStill ? 0 : Math.round(rideCamera.wide * share * 4) / 4;

		const ground = this.getRideHeight(state) ?? this.camera.position.y - this.eyeHeight;
		// what the mouse or the thumb turned since the last frame
		const turned = MathUtils.normalizeAngle(this.yaw - this.rideYaw + Math.PI) - Math.PI;
		this.sinceLook = Math.abs(turned) > 1e-6 || this.lookTouch ? 0 : this.sinceLook + deltaTime;
		this.rideLook += turned;

		if (this.sinceLook > LookBackDelay && Math.abs(state.speed) > 1) {
			this.rideLook *= Math.exp(-LookBackRate * deltaTime);
		}

		// from behind it trails the turn; the driver's own head does not
		const facing = state.heading + (inSeat ? rideCamera.look : 0);
		const behind = rideCamera.heading + rideCamera.look * (spec.lookBehind ?? 0);
		this.rideYaw = getForwardYaw(this.isThirdPerson && !isStill ? behind : facing) + this.rideLook;
		this.yaw = MathUtils.normalizeAngle(this.rideYaw);
		this.rideYaw = this.yaw;

		// on two wheels the head goes to the side with them
		const {up, left, forward} = spec.eye;
		const lean = spec.lean > 0 ? state.lean : 0;
		const seat = {...spec, eye: {left: left - Math.sin(lean) * up, up: up * Math.cos(lean), forward}};
		const eye = getDriverEye(state, seat, ground, scale);
		this.eyeHeight = eye.y - ground;
		this.camera.position.set(eye.x, eye.y, eye.z);

		if (this.isThirdPerson) {
			const [overX, overZ] = isStill ? [state.x, state.z] : getVehiclePoint(state, framing.aside, 0, scale);
			const camera = getChaseCamera(
				{...state, x: overX, z: overZ}, isStill ? spec : {...spec, chase}, ground, this.yaw, this.pitch, scale, this.isCameraBlocked(ground)
			);
			const [keptX, keptZ] = this.ride.keepCamera?.(camera.x, camera.z) ?? [camera.x, camera.z];

			if ((keptX !== camera.x || keptZ !== camera.z) && !this.isCameraBlocked(ground)(keptX, camera.y, keptZ)) {
				Object.assign(camera, {x: keptX, z: keptZ});
			}

			this.boom.set(camera.x - eye.x, camera.y - eye.y, camera.z - eye.z);
			// coming in is at once, or it would look through
			this.boomDistance = camera.distance;
			this.camera.position.set(camera.x, camera.y, camera.z);
		} else {
			this.boomDistance = 0;
		}

		// Only in the picture: the boom takes it off again before the next step
		const [sideX, sideZ] = [-Math.sin(this.yaw) * shakeX, Math.cos(this.yaw) * shakeX];
		this.boom.set(this.boom.x + sideX, this.boom.y + shakeY, this.boom.z + sideZ);
		this.camera.position.set(this.camera.position.x + sideX, this.camera.position.y + shakeY, this.camera.position.z + sideZ);
	}

	/** The start of the game: wakes up inside a house near this place, with the rest hidden until then */
	public wakeAt(x: number, z: number): void {
		this.walkTo(x, z);
		this.landing.atHome = true;
		this.landing.maxWait = MaxHomeMapWait;

		this.showCover();
	}

	/**
	 * Back to where the game was left (#612), covered like waking up. `water` says where nobody stands.
	 * False when there is no room there
	 */
	public resumeAt(x: number, z: number, yaw: number, water: Promise<(x: number, z: number) => boolean>): Promise<boolean> {
		this.walkTo(x, z, yaw);
		const landing = this.landing;
		landing.maxWait = MaxHomeMapWait;
		landing.isChecking = true;
		this.showCover();
		const isStanding = this.waitForLanding();

		water.then(isWater => {
			if (this.landing === landing) {
				this.isLandingWater = isWater;
				landing.isChecking = false;
			}
		});

		return isStanding;
	}

	private showCover(): void {
		this.cover?.remove();
		this.cover = document.createElement('div');
		this.cover.textContent = '起床中…';
		this.cover.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;' +
			'background:#14110d;color:#d8cfc0;font:18px sans-serif;';
		document.body.appendChild(this.cover);
		this.coverTime = CoverLinger;
	}

	private updateCover(deltaTime: number): void {
		if (!this.cover || this.walkState === 'landing') {
			return;
		}

		this.coverTime -= deltaTime;

		if (this.coverTime <= 0 || this.walkState !== 'walking') {
			this.cover.remove();
			this.cover = null;
		}
	}

	/** Opens the houses around and stands in the nearest one. False while still looking */
	private wakeHome(deltaTime: number): boolean {
		const {x, z} = this.landing;
		const ground = (px: number, pz: number): number | null => this.getGroundHeight(px, pz);
		// farther places are only tried when nothing opens near
		const rings = Math.floor(this.landing.ready / (2 * HomeSettleWait));
		const places = HomeSearch.filter(([dx, dz]) => Math.max(Math.abs(dx), Math.abs(dz)) <= 40 * rings);

		const until = performance.now() + LandingTime;

		// on with this in the next frame: the places that are farther wait for the nearer ones
		if (!places.every(([dx, dz]) => this.collision.openNear(x + dx, z + dz, ground, until - performance.now()))) {
			return false;
		}

		// capped, so that a slow device gets as many looks as a fast one
		this.landing.ready += Math.min(deltaTime, MaxTimeStep);
		this.landing.tries++;

		const home = this.landing.ready > HomeSettleWait && this.collision.findHome(x, z, BodyRadius);

		if (!home || Math.hypot(home.x - x, home.z - z) > HomeRadius) {
			const {ready, tries} = this.landing;
			return ready > MaxHomeSearch && tries >= MinHomeTries && this.standAt(x, z);
		}

		this.standOn(home.x, home.z, home.floorHeight);
		this.yaw = MathUtils.normalizeAngle(home.yaw);

		return true;
	}

	/** Puts the eyes over this point, with the feet at this height */
	private standOn(x: number, z: number, feet: number): void {
		this.stopBobbing();
		this.isCrouchToggled = false;
		this.eyeHeight = StandingEyeHeight;
		this.floorLift = feet - (this.getGroundHeight(x, z) ?? feet);
		this.camera.position.x = x;
		this.camera.position.y = feet + this.eyeHeight;
		this.camera.position.z = z;
		this.camera.near = getWalkNearPlane(this.camera.effectiveFov, this.camera.aspect, BodyRadius);
		this.camera.updateProjectionMatrix();
		this.velocity.set(0, 0, 0);
		this.pitch = this.isThirdPerson ? StandPitch : 0;
		this.boomDistance = 0;
		this.walkState = 'walking';
	}

	/** Where the walking person's eyes are: the camera may be behind them */
	public get eye(): Vec3 {
		const {x, y, z} = this.camera.position;

		return new Vec3(x - this.boom.x, y - this.boom.y - this.bobOffset, z - this.boom.z);
	}

	/** How high the person's feet are */
	public get feetHeight(): number {
		return this.eye.y - this.eyeHeight;
	}

	/** How far the camera is behind the person, 0 when looking through their eyes */
	public get cameraDistance(): number {
		return this.walkState === 'walking' ? this.boomDistance : 0;
	}

	private removeBoom(): void {
		this.camera.position.x -= this.boom.x;
		this.camera.position.y -= this.boom.y;
		this.camera.position.z -= this.boom.z;
		this.boom.set(0, 0, 0);
	}

	/** How far down the camera looks */
	private get shownPitch(): number {
		return this.pitch + (this.walkState === 'walking' && !this.ride && !this.thrown ? this.wallSight.tilt : 0);
	}

	private addBoom(deltaTime: number): void {
		if (this.walkState !== 'walking') {
			this.wallSight.reset();
			this.boomDistance = 0;
			this.viewBlend = this.isThirdPerson ? 1 : 0;
			return;
		}

		const previousBlend = this.viewBlend;

		// Even with reduced motion the camera glides: a jump-cut into the eyes
		// is the jarring part, and the owner still saw one with the instant path
		this.viewBlend = stepViewBlend(this.viewBlend, this.isThirdPerson, deltaTime);
		// The look levels out as the camera comes in, by the same total the old instant switch used
		this.pitch = stepSwitchedPitch(this.pitch, this.viewBlend - previousBlend);

		if (this.viewBlend === 0) {
			this.wallSight.reset();
			this.boomDistance = 0;
			this.boomSide = null;
			return;
		}

		const eye = this.camera.position;
		const {x: eyeX, y: eyeY, z: eyeZ} = eye;
		const feet = eye.y - this.eyeHeight;
		const ceiling = this.collision.getCeilingHeight(eye.x, eye.z, feet);
		const climb = this.collision.getClimb(eye.x, eye.z, feet, this.yaw);

		this.climb = MathUtils.lerp(this.climb, climb, 1 - Math.exp(-ClimbRate * deltaTime));

		const isBlockedInside = this.collision.getIndoorView(eye.x, eye.z, eye.y, CameraRadius);
		const isCutInside = isBlockedInside && this.collision.getIndoorView(eye.x, eye.z, eye.y, SightRadius);
		// the camera goes no farther than this from the eyes, with its shoulder
		const around = isBlockedInside ? null : this.collision.lookAround(eye.x, eye.z, feet, BoomOutdoors + 0.5, CameraRadius);
		const isOutside = around !== null && ceiling === null;
		const garden = isOutside ? this.gardenWalls.getNear(eyeX, eyeZ, SightReach, (x, z) => this.getGroundHeight(x, z)) : [];
		const wanted = isOutside ? getRoomBehind(garden, eye, feet, this.yaw, BoomOutdoors) : BoomIndoors;
		const boom = getBoom(eye, this.yaw, this.pitch, isBlockedInside ?? ((x, y, z): boolean => {
			const ground = this.getGroundHeight(x, z);

			if (ground !== null && y < ground + CameraRadius) {
				return true;
			}

			const headroom = around.getHeadroom(x, z);

			if (headroom !== null && y > headroom - CameraRadius) {
				return true;
			}

			return around.isInWay(x, z);
		}), wanted * easeViewBlend(this.viewBlend), this.boomDistance, deltaTime, this.climb, isCutInside, this.boomSide);

		this.boom.set(boom.x, boom.y, boom.z);
		this.boomDistance = boom.distance;
		this.boomSide = isCutInside ? boom.side : null;
		this.camera.position.x += boom.x;
		this.camera.position.y += boom.y;
		this.camera.position.z += boom.z;

		const share = easeViewBlend(this.viewBlend) * (1 - this.aim);

		this.wallSight.update(this.camera.position, {x: eyeX, y: eyeY, z: eyeZ}, feet, this.yaw, isOutside ? share : 0, MaxBoomPitch - this.pitch, isOutside ? {
			getWalls: () => [...garden, ...around.getWalls()],
			getRoof: (x, z) => this.collision.getRoofHeight(x, z),
			getGround: (x, z) => this.getGroundHeight(x, z)
		} : null, deltaTime);
		this.boom.y += this.wallSight.lift;
		this.camera.position.y += this.wallSight.lift;
	}

	private updateLanding(deltaTime: number): void {
		const {x, z} = this.landing;
		this.landing.waited += deltaTime;

		// waking up waits longer for the map: the screen is covered meanwhile
		const isReady = this.collision.isLoaded(x, z) || this.landing.waited > this.landing.maxWait;

		// somebody is waiting for an answer and the ground has not come (#631)
		if (this.landing.giveUpAfter && this.landing.waited > this.landing.giveUpAfter && this.getGroundHeight(x, z) === null) {
			this.isGroundMissing = true;
			this.walkState = 'placing';
			this.endLanding(false);
			return;
		}

		if (!isReady || this.getGroundHeight(x, z) === null || this.landing.isChecking && this.landing.waited <= this.landing.maxWait) {
			return;
		}

		if (this.landing.atHome) {
			if (!this.wakeHome(deltaTime) && this.landing.ready > MaxHomeSearch && this.landing.tries >= MinHomeTries) {
				// no house and no place to stand either
				this.walkState = 'placing';
			}

			return;
		}

		this.landing.search ??= this.findSpot(x, z);

		const found = advance(this.landing.search, LandingTime);

		if (!found) {
			return;
		}

		// Nowhere to stand: the player picks the spot
		const {isFromSky} = this.landing;
		const isStanding = this.standAt(x, z, found.value);

		if (isStanding && isFromSky) {
			this.falling = startFall();
		}

		if (!isStanding) {
			this.walkState = 'placing';
		}

		this.endLanding(isStanding);
	}

	private findSpot(x: number, z: number): Generator<void, {x: number; z: number} | null> {
		return this.collision.findOutdoorsInSteps(x, z, (px, pz) => (
			!this.collision.isLoaded(px, pz) && this.isLandingWater?.(px, pz) ? null : this.getGroundHeight(px, pz)
		), BodyRadius);
	}

	/** What is being looked for while somebody is on the ground of a landmark; `solids`: how many things had walls by then */
	private wayOut: {solids: number; steps: Generator<void, {x: number; z: number} | null>} = null;

	/** Out of a landmark whose walls came when one was there already (#1459), on foot or driving */
	private leaveLandmark(): void {
		const driven = this.ride?.state;
		const {x, z} = driven ?? this.eye;

		// carried along by something, or on a bridge over it
		if (this.ride?.move || !this.collision.getSite(x, z) || this.collision.getDeckHeight(x, z, this.feetHeight) !== null) {
			this.wayOut = null;
			return;
		}

		const count = this.collision.solids.length;

		// asked again only when more has come: who is not shut in then can walk
		if (this.wayOut?.solids !== count) {
			this.wayOut = {solids: count, steps: this.findWayOut(x, z)};
		}

		const found = this.wayOut.steps && advance(this.wayOut.steps, WayOutTime);

		if (!found) {
			return;
		}

		this.wayOut.steps = null;

		if (!found.value) {
			return;
		}

		if (driven) {
			driven.x = found.value.x;
			driven.z = found.value.z;
			driven.speed = driven.slide = 0;
		} else {
			this.removeBoom();
			this.standAt(x, z, found.value);
		}
	}

	private *findWayOut(x: number, z: number): Generator<void, {x: number; z: number} | null> {
		const {spec, scale} = this.ride ?? {};
		const getGround = (px: number, pz: number): number | null => this.getGroundHeight(px, pz);

		if (!(yield* this.collision.isShutInSteps(x, z, getGround, spec ? spec.width / 2 * scale : BodyRadius))) {
			return null;
		}

		// room for the whole vehicle, whichever way it faces
		return yield* this.collision.findOutdoorsInSteps(x, z, getGround, spec ? spec.length / 2 * scale : BodyRadius);
	}

	/** Puts the person on the ground at this point, or next to the house that is there */
	private standAt(x: number, z: number, spot: {x: number; z: number} | null = finish(this.findSpot(x, z))): boolean {
		if (!spot) {
			return false;
		}

		this.stopBobbing();
		this.isCrouchToggled = false;
		this.camera.position.x = spot.x;
		this.eyeHeight = StandingEyeHeight;
		this.floorLift = 0;
		this.camera.position.y = this.getGroundHeight(spot.x, spot.z) + this.eyeHeight;
		this.camera.position.z = spot.z;
		this.camera.near = getWalkNearPlane(this.camera.effectiveFov, this.camera.aspect, BodyRadius);
		this.camera.updateProjectionMatrix();
		this.velocity.set(0, 0, 0);
		this.pitch = this.isThirdPerson ? this.arrivalPitch : 0;
		this.boomDistance = 0;
		const feet = this.camera.position.y - this.eyeHeight;
		this.yaw = MathUtils.normalizeAngle(getOpenYaw(this.yaw, (dx, dz) => {
			const pushed = this.collision.push(spot.x + dx, spot.z + dz, feet, BodyRadius);

			// Not exact equality: the push works in tile coordinates and rounds
			return Math.hypot(pushed.x - spot.x - dx, pushed.z - spot.z - dz) > 0.01;
		}));
		this.walkState = 'walking';

		return true;
	}

	private clickEvent(e: MouseEvent): void {
		if (this.walkState !== 'placing') {
			// ?debug: a click shows the material of the ground (#458), and the mouse stays free for the next one
			// nor does a finger take it (#1194): the click that follows one on a button that has gone lands on the picture
			if (!pickMode.isOn && (e as PointerEvent).pointerType !== 'touch') {
				this.lockPointer();
			}
		} else if (Math.hypot(e.clientX - this.pressPoint.x, e.clientY - this.pressPoint.y) <= ClickSlop) {
			this.drop(e.clientX, e.clientY);
		}
	}

	/** Stands on the ground seen at this point of the screen */
	public drop(clientX: number, clientY: number): void {
		const point = this.isEnabled ? this.pickGround(clientX, clientY) : null;

		// A click on a roof or a wall puts the person next to the house, not inside it
		if (point) {
			this.standAt(point.x, point.z);
		}
	}

	/** Where the ground, or a house, is seen at this point of the screen */
	public pickGround(clientX: number, clientY: number): Vec3 | null {
		const rect = this.element.getBoundingClientRect();
		const tan = Math.tan(MathUtils.toRad(this.camera.effectiveFov) / 2);
		const sx = ((clientX - rect.left) / rect.width * 2 - 1) * tan * this.camera.aspect;
		const sy = (1 - (clientY - rect.top) / rect.height * 2) * tan;
		const forward = MathUtils.polarToCartesian(this.yaw, -this.shownPitch);
		const up = MathUtils.polarToCartesian(this.yaw, Math.PI / 2 - this.shownPitch);
		const right = new Vec3(-Math.sin(this.yaw), 0, Math.cos(this.yaw));
		const ray = Vec3.normalize(Vec3.add(
			forward,
			Vec3.add(Vec3.multiplyScalar(right, sx), Vec3.multiplyScalar(up, sy))
		));

		for (let distance = 1; distance < MaxDropDistance; distance += Math.max(1, distance * 0.005)) {
			const point = Vec3.add(this.camera.position, Vec3.multiplyScalar(ray, distance));
			const ground = this.getGroundHeight(point.x, point.z);

			const roof = ground === null ? null : this.collision.getRoofHeight(point.x, point.z);
			const hitsBuilding = roof !== null && point.y <= roof && this.collision.isIndoors(point.x, point.z, ground);

			if (ground === null || (point.y > ground && !hitsBuilding)) {
				continue;
			}

			return point;
		}

		return null;
	}

	private lockPointer(): void {
		if (!this.isEnabled || this.lens || !this.element.requestPointerLock) {
			return;
		}

		// The browser refuses it for about a second after Esc. Dragging still works then
		const promise = this.element.requestPointerLock() as unknown as Promise<void> | undefined;
		promise?.catch?.((): void => undefined);
	}

	/** A step aside asked for and not yet taken: -1 left, 1 right (#713) */
	private dodgeAsked: number = 0;
	private lastTap: {code: string; at: number} = null;
	private dash: {x: number; z: number; left: number} = null;

	public takeDodge(): number {
		const asked = this.dodgeAsked;
		this.dodgeAsked = 0;

		return asked;
	}

	/** One quick step to the side, stopped by walls like any other */
	public dodge(side: number, metres: number, seconds: number): void {
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(this.camera.position.x, this.camera.position.z).lat);
		const speed = side * metres * scale / seconds;

		this.dash = {x: -Math.sin(this.yaw) * speed, z: Math.cos(this.yaw) * speed, left: seconds};
	}

	/** Radians a finger has turned the eyes since this was last asked (#712) */
	private fingerTurned: number = 0;

	public takeFingerTurn(): number {
		const turned = this.fingerTurned;
		this.fingerTurned = 0;

		return turned;
	}

	private look(dx: number, dy: number, sensitivity: number): void {
		const turn = sensitivity * getAimTurn(this.aim) / this.magnified;

		if (sensitivity === TouchSensitivity) {
			this.fingerTurned += Math.hypot(dx, dy) * turn;
		}

		this.yaw += dx * turn;
		this.pitch += dy * turn;
	}

	/** The thumb on the trigger turns the eyes too: the other one walks (#571) */
	public dragView(dx: number, dy: number): void {
		if (this.isEnabled) {
			this.look(dx, dy, TouchSensitivity);
		}
	}

	/** Turns the eyes by itself, radians: to the right and down (#712) */
	public turnView(right: number, down: number): void {
		if (this.isEnabled) {
			this.yaw += right;
			this.pitch += down;
		}
	}

	/** Radians, positive is up and to the right; nothing with reduced motion */
	public liftView(up: number, right: number = 0): void {
		if (!this.isMotionReduced) {
			this.pitch -= up;
			this.yaw += right;
		}
	}

	/** Whoever aims looks through their own eyes, and is behind the shoulder again after it (#567) */
	public setAiming(isAiming: boolean): void {
		if (isAiming && this.isThirdPerson) {
			this.toggleThirdPerson();
			this.isAimSwitched = true;
		} else if (!isAiming && this.isAimSwitched) {
			this.isAimSwitched = false;

			if (!this.isThirdPerson) {
				this.toggleThirdPerson();
			}
		}
	}

	/** Shift is down: running on purpose ends the aiming */
	public get isRunKeyDown(): boolean {
		return this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
	}

	private mouseMoveEvent(e: MouseEvent): void {
		if (this.isEnabled && (this.isDragging || document.pointerLockElement === this.element)) {
			this.look(e.movementX, e.movementY, MouseSensitivity);
		}
	}

	private wheelEvent(e: WheelEvent): void {
		if (!this.isEnabled) {
			return;
		}

		e.preventDefault();
		this.setSpeed(this.speed * (e.deltaY < 0 ? WheelSpeedFactor : 1 / WheelSpeedFactor));
	}

	public setSpeed(speed: number): void {
		this.speed = MathUtils.clamp(speed, Config.FlightMinSpeed, Config.FlightMaxSpeed);
	}

	private keyDownEvent(e: KeyboardEvent): void {
		if (
			!this.isEnabled || !this.isInFocus || e.ctrlKey || e.metaKey || e.altKey ||
			!MovementKeys.includes(e.code)
		) {
			return;
		}

		e.preventDefault();

		if ((e.code === 'KeyA' || e.code === 'KeyD') && !e.repeat && !this.pressedKeys.has(e.code) && this.walkState === 'walking') {
			const now = performance.now();

			if (this.lastTap?.code === e.code && now - this.lastTap.at <= DoubleTap) {
				this.dodgeAsked = e.code === 'KeyA' ? -1 : 1;
				this.lastTap = null;
			} else {
				this.lastTap = {code: e.code, at: now};
			}
		}

		if (e.code === 'KeyC' && this.walkState === 'walking') {
			pressed('crouch');
		}

		this.pressedKeys.add(e.code);
	}

	private touchStartEvent(e: TouchEvent): void {
		if (!this.isEnabled) {
			return;
		}

		e.preventDefault();

		for (const {identifier: id, clientX: x, clientY: y} of Array.from(e.changedTouches)) {
			const touch: TouchPoint = {id, startX: x, startY: y, x, y, at: e.timeStamp};

			if (x < window.innerWidth / 2 && !this.stickTouch && !this.pads && !this.ride?.seat && !this.lens) {
				this.stickTouch = touch;
				this.lockedStick = null;
			} else if (!this.lookTouch) {
				this.lookTouch = touch;
			}
		}
	}

	private touchMoveEvent(e: TouchEvent): void {
		if (!this.isEnabled) {
			return;
		}

		e.preventDefault();

		for (const {identifier: id, clientX: x, clientY: y} of Array.from(e.changedTouches)) {
			if (this.lookTouch?.id === id) {
				this.look(x - this.lookTouch.x, y - this.lookTouch.y, TouchSensitivity);
			}

			for (const touch of [this.stickTouch, this.lookTouch]) {
				if (touch?.id === id) {
					touch.x = x;
					touch.y = y;
				}
			}
		}
	}

	private touchEndEvent(e: TouchEvent): void {
		for (const {identifier: id, clientX, clientY} of Array.from(e.changedTouches)) {
			const touch = [this.stickTouch, this.lookTouch].find(t => t?.id === id);

			if (
				this.walkState === 'placing' && touch && e.type === 'touchend' &&
				Math.hypot(clientX - touch.startX, clientY - touch.startY) <= ClickSlop
			) {
				this.drop(clientX, clientY);
			}

			if (this.stickTouch?.id === id) {
				const {x, y, startX, startY} = this.stickTouch;

				if (e.type === 'touchend' && this.walkState === 'walking' && !this.ride && locksRun(x - startX, y - startY, StickRadius)) {
					this.lockedStick = this.stickTouch;
				}

				const [dx, dy] = [x - startX, y - startY];

				if (e.type === 'touchend' && this.walkState === 'walking' && !this.ride &&
					e.timeStamp - this.stickTouch.at <= Tuning.game.flickSeconds * 1000 &&
					Math.abs(dx) >= FlickDistance && Math.abs(dx) > 2 * Math.abs(dy)) {
					this.dodgeAsked = Math.sign(dx);
				}

				this.stickTouch = null;
			}

			if (this.lookTouch?.id === id) {
				this.lookTouch = null;
			}
		}
	}

	private releaseInput(): void {
		this.pressedKeys.clear();
		this.isDragging = false;
		this.stickTouch = null;
		this.lockedStick = null;
		this.lookTouch = null;
		this.verticalInput = 0;
		this.stickRing.update(null, false);
	}

	public override enable(): void {
		super.enable();
		this.velocity.set(0, 0, 0);
	}

	public override disable(): void {
		super.disable();

		if (this.walkState !== 'off') {
			this.toggleWalk();
		}

		this.releaseInput();

		if (document.pointerLockElement === this.element) {
			document.exitPointerLock();
		}
	}

	private updateCameraProjectionMatrix(): void {
		this.camera.near = NearPlane;
		this.camera.far = FarPlane;
		this.camera.updateProjectionMatrix();
	}

	private getGroundHeight(x: number, z: number): number | null {
		return this.terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);
	}

	public syncWithCamera(prevNavigator: ControlsNavigator): void {
		if (prevNavigator) {
			this.pitch = prevNavigator.getCurrentState().pitch;
			this.yaw = prevNavigator.getCurrentState().yaw;
		}

		this.updateCameraProjectionMatrix();
	}

	public syncWithState(state: ControlsState): void {
		// Jumping to a place (search, address bar) leaves the person behind
		this.walkState = 'off';
		this.endRide();
		this.stopBobbing();
		this.boom.set(0, 0, 0);
		this.updateFieldOfView();

		this.pitch = state.pitch;
		this.yaw = state.yaw;

		const direction = MathUtils.polarToCartesian(this.yaw, -this.pitch);
		const height = this.getGroundHeight(state.x, state.z);

		// The ground may be loaded later, the camera is raised then
		this.needsGroundHeight = height === null;
		this.camera.position.x = state.x - direction.x * state.distance;
		this.camera.position.y = (height ?? 0) - direction.y * state.distance;
		this.camera.position.z = state.z - direction.z * state.distance;

		this.updateCameraProjectionMatrix();
	}

	/** Describes the camera by the point on the ground it looks at, the same way as the map mode does */
	public getCurrentState(): ControlsState {
		const {x, y, z} = this.walkState === 'walking' ? this.eye : this.camera.position;
		const pitch = Math.max(this.pitch, MinHashPitch);
		const direction = MathUtils.polarToCartesian(this.yaw, -pitch);
		const height = y - (this.getGroundHeight(x, z) ?? 0);
		const distance = MathUtils.clamp(
			height / Math.sin(pitch),
			Config.MinCameraDistance,
			Config.MaxCameraDistance - 1
		);

		return {
			x: x + direction.x * distance,
			z: z + direction.z * distance,
			pitch,
			yaw: this.yaw,
			distance
		};
	}

	private getAxis(positive: string[], negative: string[]): number {
		const isPressed = (codes: string[]): number => codes.some(code => this.pressedKeys.has(code)) ? 1 : 0;

		return isPressed(positive) - isPressed(negative);
	}

	private get walkingTouch(): TouchPoint | null {
		return this.stickTouch ?? (this.walkState === 'walking' && !this.ride ? this.lockedStick : null);
	}

	public get isStickUsed(): boolean {
		return this.walkingTouch !== null;
	}

	/** The walking keys or the thumb ask to go somewhere */
	public get isPushing(): boolean {
		const [x, y] = this.getStick();

		return x !== 0 || y !== 0 || ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(code => this.pressedKeys.has(code));
	}

	/** Onto a place a step or two away on the same floor, just as it is given: out of a tight spot (#810) */
	public nudgeTo(x: number, z: number): void {
		this.removeBoom();
		this.camera.position.x = x;
		this.camera.position.z = z;
		this.velocity.set(0, 0, 0);
	}

	private getStick(): [number, number] {
		const touch = this.walkingTouch;

		if (!touch) {
			return [0, 0];
		}

		const {x, y, startX, startY} = touch;

		// On the street a thumb that only rests or trembles must not make the person creep
		if (this.walkState === 'walking') {
			return getStickVector(x - startX, startY - y, StickRadius);
		}

		return [
			MathUtils.clamp((x - startX) / StickRadius, -1, 1),
			MathUtils.clamp((startY - y) / StickRadius, -1, 1)
		];
	}

	private isStickRunning(): boolean {
		const touch = this.walkingTouch;

		return !!touch && Math.hypot(touch.x - touch.startX, touch.y - touch.startY) >= StickRunDistance;
	}

	/** Only on the street: in flight the thumb has no run */
	private updateStickRing(): void {
		const touch = this.walkState === 'walking' ? this.walkingTouch : null;
		const [x, y] = this.getStick();
		const isRunning = this.isStickRunning() && getWalkSpeed(y, x, true, this.isCrouching()) === RunSpeed;

		this.stickRing.update(touch, isRunning);
	}

	public isCrouching(): boolean {
		return this.isCrouchToggled || this.pressedKeys.has('KeyC');
	}

	private updateVelocity(deltaTime: number): void {
		const isWalking = this.walkState === 'walking';

		// while the place to stand is being loaded or picked, the keys do not fly either
		if (!isWalking && !canFly) {
			this.velocity.set(0, 0, 0);
			return;
		}

		const forward = MathUtils.polarToCartesian(this.yaw, isWalking ? 0 : -this.pitch);
		const right = new Vec3(-Math.sin(this.yaw), 0, Math.cos(this.yaw));
		const [stickX, stickY] = this.getStick();
		const forwardInput = this.isHeld ? 0 : this.getAxis(['KeyW'], ['KeyS']) + stickY;
		const rightInput = this.isHeld ? 0 : this.getAxis(['KeyD'], ['KeyA']) + stickX;
		const upInput = this.getAxis(['Space', 'KeyE'], ['KeyQ', 'KeyC']) + this.verticalInput;
		const isFast = this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');

		let direction = Vec3.add(Vec3.multiplyScalar(forward, forwardInput), Vec3.multiplyScalar(right, rightInput));
		direction = Vec3.add(direction, new Vec3(0, isWalking ? 0 : upInput, 0));

		const length = Math.hypot(direction.x, direction.y, direction.z);
		const speed = isWalking ?
			getWalkSpeed(forwardInput, rightInput, (isFast || this.isStickRunning()) && this.aim < 0.5, this.isCrouching()) * getAimWalk(this.aim) * this.pace * (this.swimmer?.pace ?? 1) :
			this.speed * (isFast ? FastMovementFactor : 1);
		const target = Vec3.multiplyScalar(direction, length > 1 ? speed / length : speed);
		const alpha = 1 - Math.exp(-(isWalking ? getWalkRate(forwardInput, rightInput) : Acceleration) * deltaTime);

		this.velocity.set(
			MathUtils.lerp(this.velocity.x, target.x, alpha),
			MathUtils.lerp(this.velocity.y, target.y, alpha),
			MathUtils.lerp(this.velocity.z, target.z, alpha)
		);
	}

	private updateHeight(deltaTime: number): void {
		const {x, z} = this.camera.position;
		const height = this.getGroundHeight(x, z);

		if (height === null) {
			return;
		}

		if (this.needsGroundHeight) {
			this.needsGroundHeight = false;
			this.camera.position.y += height;
		}

		const feet = this.camera.position.y - this.eyeHeight;
		const floor = this.walkState === 'walking' ?
			this.mover?.floor(x, z, feet) ?? this.collision.getFloorHeight(x, z, feet) :
			null;

		if (this.swim(x, z, floor !== null, deltaTime)) {
			return;
		}

		if (this.walkState === 'walking') {
			this.eyeHeight = stepEyeHeight(this.eyeHeight, this.isCrouching(), deltaTime);
			const isBed = this.collision.isBed(x, z, floor);
			const isBelow = isBed || floor !== null && !!this.mover?.isSunk?.(x, z);
			// in a cave (#1194) the slope of the mountain above is nothing to the feet
			this.floorLift = stepFloorLift(isBed ? feet - height : this.floorLift, height, floor, deltaTime, isBelow);
		}

		this.camera.position.y = this.walkState === 'walking' ?
			height + this.floorLift + this.eyeHeight :
			Math.max(this.camera.position.y, height + Config.MinFreeCameraHeight);
	}

	/** In the water the eyes go by its surface. False on dry land */
	private swim(x: number, z: number, isOnFloor: boolean, deltaTime: number): boolean {
		const eye = this.walkState === 'walking' ?
			this.swimmer?.update(x, z, this.pitch, deltaTime, isOnFloor, this.yaw, this.pressedKeys) ?? null :
			null;

		if (eye === null) {
			if (this.wasThirdPerson !== null) {
				this.isThirdPerson = this.wasThirdPerson;
				this.wasThirdPerson = null;
			}

			return false;
		}

		this.wasThirdPerson ??= this.isThirdPerson;
		this.isThirdPerson = false;
		this.isCrouchToggled = false;
		this.floorLift = 0;
		this.eyeHeight = eye;
		// against the surface, which for the sea is at 0: under a cliff the heights of the land go on over the water
		this.camera.position.y = eye;
		// no steps and no panting in the water
		this.camera.position.y -= this.bobOffset;
		this.bobOffset = 0;
		this.isFootfall = false;

		return true;
	}

	/** Moves in short steps, each stopped by the walls. Along a wall the person slides */
	private walk(deltaTime: number): void {
		let [vx, vz] = [this.velocity.x, this.velocity.z];

		if (this.dash) {
			const share = Math.min(this.dash.left, deltaTime) / (deltaTime || 1);
			vx += this.dash.x * share;
			vz += this.dash.z * share;
			this.dash.left -= deltaTime;
			this.dash = this.dash.left > 0 && !this.isHeld ? this.dash : null;
		}

		const length = Math.hypot(vx, vz) * deltaTime;
		const steps = Math.max(1, Math.ceil(length / MaxWalkStep));
		const feet = this.camera.position.y - this.eyeHeight;

		for (let i = 0; i < steps; i++) {
			const toX = this.camera.position.x + vx * deltaTime / steps;
			const toZ = this.camera.position.z + vz * deltaTime / steps;
			const swum = this.swimmer?.step(this.camera.position, toX, toZ);
			const {x, z} = swum ?
				this.collision.push(swum.x, swum.z, feet, BodyRadius) :
				this.collision.pushOnFoot(this.camera.position, toX, toZ, feet, BodyRadius);

			if (this.mover?.blocks(x, z, feet)) {
				break;
			}

			this.camera.position.x = x;
			this.camera.position.z = z;
		}
	}

	/** Puts the person where the mover says, when it does */
	private carry(deltaTime: number): boolean {
		const {x, y, z} = this.camera.position;
		const spot = this.mover?.move({x, z, feet: y - this.eyeHeight, yaw: this.yaw}, deltaTime);

		if (!spot) {
			return false;
		}

		this.velocity.set(0, 0, 0);
		this.dash = null;
		this.floorLift = spot.feet - (this.getGroundHeight(spot.x, spot.z) ?? spot.feet);
		this.camera.position.x = spot.x;
		this.camera.position.y = spot.feet + this.eyeHeight;
		this.camera.position.z = spot.z;

		return true;
	}

	/** Widens the view on the street, and puts it back after. The screen may be turned at any time */
	private updateFieldOfView(): void {
		const minFov = this.walkState === 'walking' ? getWalkFov(this.camera.fov, this.camera.aspect) + this.runFov + this.fightFov + this.rideWide : 0;

		const zoom = this.lens ? Math.max(this.camera.fov, minFov) / this.lens.fov : this.walkState === 'walking' ? getAimZoom(this.aim, this.camera.aspect) * this.magnified : 1;

		const isChanged = this.camera.minFov !== minFov || this.camera.zoomFactor !== zoom;
		this.camera.minFov = minFov;
		this.camera.zoomFactor = zoom;

		// The window or the settings may change while standing by a wall
		const near = this.walkState === 'walking' ?
			getWalkNearPlane(this.camera.effectiveFov, this.camera.aspect, BodyRadius + (CameraRadius - BodyRadius) * this.viewBlend) :
			this.camera.near;

		if (isChanged || this.camera.near !== near) {
			this.camera.near = near;
			this.camera.updateProjectionMatrix();
		}
	}

	/** Puts the eyes back to their level height */
	private stopBobbing(): void {
		this.camera.position.y -= this.bobOffset;
		this.bobOffset = 0;
		this.runFov = 0;
		this.fightFov = 0;
		this.headBob.reset();
		this.breath.reset();
	}

	public update(frameTime: number): void {
		// After a stall the camera must not jump through half of the town
		const deltaTime = Math.min(frameTime, MaxTimeStep);

		// in a vehicle the arrows drive
		const turn = this.ride && !this.ride.seat ? 0 : getKeyTurnSpeed(this.walkState === 'walking') * deltaTime;
		this.yaw += this.getAxis(['ArrowRight'], ['ArrowLeft']) * turn;
		this.pitch += this.getAxis(['ArrowDown'], ['ArrowUp']) * turn;
		this.pitch = MathUtils.clamp(
			this.pitch,
			MathUtils.toRad(Config.MinFreeCameraPitch),
			MathUtils.toRad(Config.MaxFreeCameraPitch)
		);

		// a finger sliding down went on to straight above the head (#827)
		if (this.walkState === 'walking') {
			const blend = this.ride?.seat ? 0 : this.ride ? Number(this.isThirdPerson) : this.viewBlend;
			this.pitch = limitPitch(this.pitch, blend, MathUtils.toRad(Config.MaxFreeCameraPitch));
		}

		this.yaw = MathUtils.normalizeAngle(this.yaw);

		this.isFootfall = false;

		if (this.walkState === 'walking') {
			this.collision.prepareNear(this.camera.position.x, this.camera.position.z, PrepareTime);

			if (!this.thrown && !this.falling) {
				this.leaveLandmark();
			}
		}

		if (this.ride) {
			this.stickRing.update(this.stickTouch, false);
			this.updateRide(deltaTime);
			this.finishUpdate(frameTime);

			return;
		}

		if (this.thrown) {
			this.stickRing.update(this.stickTouch, false);
			this.updateThrown(deltaTime);
			this.finishUpdate(frameTime);

			return;
		}

		this.updateVelocity(deltaTime);
		this.updateStickRing();

		this.removeBoom();
		this.camera.position.y -= this.bobOffset + this.fallShown;
		this.bobOffset = 0;
		this.fallShown = 0;

		// nobody walks in the air
		if (this.falling) {
			this.velocity.set(0, 0, 0);
		}

		if (this.walkState === 'landing') {
			this.velocity.set(0, 0, 0);
			this.updateLanding(frameTime);
		}

		let isCarried = false;

		if (this.walkState === 'walking') {
			this.collision.openNear(
				this.camera.position.x, this.camera.position.z, (x, z) => this.getGroundHeight(x, z),
				this.cover ? LandingTime : MathUtils.clamp(frameTime * 100, OpenTime, OpenTimeMost),
				this.cover ? null : this.camera.position.y
			);
			const {x, z} = this.camera.position;
			isCarried = this.carry(deltaTime);

			if (!isCarried) {
				this.walk(deltaTime);
			}

			const moved = Math.hypot(this.camera.position.x - x, this.camera.position.z - z);
			// Counted with reduced motion too, only the eyes stay level then
			const bob = this.headBob.update(moved, deltaTime, WalkSpeed, RunSpeed);
			const breath = this.breath.update(moved, deltaTime, WalkSpeed, RunSpeed);
			this.bobOffset = this.isMotionReduced ? 0 : (bob + breath) * (1 - this.viewBlend) * getAimSway(this.aim);
			this.isFootfall = this.headBob.isFootfall;
			this.runFov = this.isMotionReduced || deltaTime <= 0 ?
				0 :
				getRunFov(moved / deltaTime, WalkSpeed, RunSpeed);
			this.fightFov = stepFightFov(this.fightFov, deltaTime);
		} else {
			this.camera.position.x += this.velocity.x * deltaTime;
			this.camera.position.y += this.velocity.y * deltaTime;
			this.camera.position.z += this.velocity.z * deltaTime;
		}

		if (!isCarried) {
			this.updateHeight(deltaTime);
		}

		this.camera.position.y += this.bobOffset;

		if (this.falling) {
			this.updateFall(deltaTime);
		}

		this.addBoom(deltaTime);
		this.finishUpdate(frameTime);
	}

	private finishUpdate(frameTime: number): void {
		this.updateFieldOfView();
		this.updateCover(frameTime);
		const {yaw, pitch} = this.lookThroughLens(frameTime) ?? {yaw: this.yaw, pitch: this.shownPitch};

		// updateMatrix() clears the rotation set by lookAt(), so it has to come first
		this.camera.updateMatrix();
		this.camera.lookAt(Vec3.add(this.camera.position, MathUtils.polarToCartesian(yaw, -pitch)));
		this.camera.updateMatrixWorld();
		this.camera.updateMatrixWorldInverse();
	}

	/** The way the camera moves counts as the boom: the eyes stay where they are for everybody who asks, and it is taken back before the next step */
	private lookThroughLens(seconds: number): Aim | null {
		const {position, aspect} = this.camera;
		const aim = this.lens?.aim({
			eye: this.eye, yaw: this.yaw, pitch: this.shownPitch, camera: position, isSeated: Boolean(this.ride?.seat), aspect, seconds
		});

		if (!aim) {
			return null;
		}

		this.boom.set(this.boom.x + aim.x - position.x, this.boom.y + aim.y - position.y, this.boom.z + aim.z - position.z);
		position.set(aim.x, aim.y, aim.z);
		this.boomDistance = aim.distance ?? this.boomDistance;

		return aim;
	}
}
