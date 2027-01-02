import {DriveInput, DriveState, VehicleSpec} from "./drive";
import {Tuning} from "~/lib/game/tuning";

// What this game does on top of partmoor's `drive` (#529): braking in a bend is a slide, the first second has a push to it,
// the camera sits back at speed, a heavy hit slows the time. Numbers only

const clamp = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value));

// 估：slower than this, or steering less, the brake is only a brake
const SlideSpeed = 5;
const SlideSteer = 0.35;

/** A phone has no handbrake: braking and steering at once is one. So is it for the keys, beside the space bar */
export function getSlideInput(input: DriveInput, state: DriveState): DriveInput {
	const isSlide = input.throttle < -0.25 && state.speed > SlideSpeed && Math.abs(input.steer) > SlideSteer;

	return isSlide ? {throttle: 0, steer: input.steer, handbrake: true} : input;
}

/** 估：share of a scooter's lean that the rider's head, and so the picture, takes */
const HeadTilt = 0.3;

// 估：how much harder it pulls from standing, and up to which share of its top speed
const LaunchPull = 0.9;
const LaunchUntil = 0.4;

/** Turns by leaning: braking in a bend is braking, not a slide, and only the space bar locks the wheel (#1335) */
export const isMotorcycle = (spec: VehicleSpec): boolean => spec.feel?.tilt !== undefined;

/** The first second has a push to it, and the tail sits down */
export function getLaunchSpec(spec: VehicleSpec, state: DriveState, input: DriveInput): VehicleSpec {
	const left = Math.max(0, 1 - state.speed / (spec.maxSpeed * LaunchUntil));

	if (!spec.feel || input.throttle <= 0.2 || state.speed < 0 || left === 0 && !spec.fade) {
		return spec;
	}

	const share = clamp(state.speed / spec.maxSpeed, 0, 1);

	return {...spec, acceleration: spec.acceleration * (1 + (spec.launch ?? LaunchPull) * left) * (1 - (spec.fade ?? 0) * share * share)};
}

/** Beside the road the tyres hold less, and grass and gravel take the speed away */
export const getGroundSpec = (spec: VehicleSpec, isOffRoad: boolean): VehicleSpec =>
	isOffRoad && spec.offRoad !== undefined ? {
		...spec, grip: spec.grip * spec.offRoad, maxSpeed: Math.min(spec.maxSpeed, spec.offSpeed ?? Infinity), drag: Math.max(spec.drag, spec.offDrag ?? 0)
	} : spec;

/** The horizon is askew for whoever rides a motorcycle: radians the picture leans to the right */
export const getHorizon = (spec: VehicleSpec, lean: number, isBehind: boolean): number =>
	spec.lean > 0 ? lean * (isBehind ? spec.horizon?.behind ?? 0 : spec.horizon?.eyes ?? HeadTilt) : 0;

/** How far the rider of a motorcycle hangs into the bend (#1335): 1 in the steepest to the right, -1 to the left. 估：little at first */
export function getRiderShift(lean: number = 0, most: number): number {
	const share = clamp(lean / most, -1, 1);

	return share * (0.4 + 0.6 * Math.abs(share));
}

// 估：how far the handlebar of a motorcycle goes at full lock, radians, and the speed at which half of that is left, m/s
const BarMost = 0.42;
const BarHalf = 5;

/** To the right is positive, as `steer`. At speed it hardly moves: the lean does the turning */
export const getBarTurn = ({steer, speed}: DriveState): number => steer * BarMost / (1 + (speed / BarHalf) ** 2);

export interface Framing {
	/** 0 standing to 1 at full speed, a little behind */
	fast: number;
	/** Metres the camera's place is to the left of the vehicle: so that the vehicle goes to the inside of the bend in the picture */
	aside: number;
}

/** 估：metres back, down and to the side at full speed */
const Back = 0.9;
const Down = 0.55;
const Aside = 1;

/** Once a frame. @returns where the chase camera sits now */
export function stepFraming(framing: Framing, state: DriveState, spec: VehicleSpec, seconds: number): VehicleSpec['chase'] {
	const share = clamp(Math.abs(state.speed) / spec.maxSpeed, 0, 1);

	framing.fast += (share * share - framing.fast) * (1 - Math.exp(-3 * seconds));
	framing.aside += (state.steer * Math.min(1, share * 1.6) * Aside - framing.aside) * (1 - Math.exp(-3.5 * seconds));

	return {back: spec.chase.back + Back * framing.fast, up: spec.chase.up - Down * framing.fast};
}

/** 估：speed into something, m/s. From `Heavy` on it is a crash; along a wall below `Graze` it is a scrape */
export const HeavyHit = 8;
export const GrazeHit = 4.5;
const SlowSeconds = 0.3;
const SlowPace = 0.3;
/** Not at every bump: seconds until it can happen again */
const SlowAgain = 4;

/** The moment of a crash: everything goes slower for a third of a second. Counts in real seconds */
export class CrashPace {
	private left: number = 0;
	private wait: number = 0;

	public hit(speed: number): void {
		if (speed >= HeavyHit && this.wait <= 0) {
			this.left = SlowSeconds;
			this.wait = SlowAgain;
		}
	}

	/** Whoever calls this decides when (runOver.ts) */
	public jolt(): void {
		this.left = SlowSeconds;
	}

	/** @param seconds real ones. @returns how many of the game go by in one of them */
	public step(seconds: number): number {
		const pace = this.left > 0 ? SlowPace : 1;

		this.left -= seconds;
		this.wait -= seconds;

		return pace;
	}
}

/** Whoever sits in the open is thrown off by a hit like this */
export const isThrown = (spec: VehicleSpec, hit: number): boolean => spec.lean > 0 && hit >= (spec.crashAt ?? Tuning.game.crashSpeed);

/** Share of the health such a fall costs: more the harder it was */
export const getCrashDamage = (hit: number): number =>
	Math.min(1, Tuning.game.crashDamage * hit / Tuning.game.crashSpeed);

/** How the rider flies, metres per second, up being y: on the way it was going, over the handlebars */
export function getThrow({heading, speed, slide = 0, hit}: DriveState, struck: number): {x: number; y: number; z: number} {
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	// the scooter has bounced already: the rider still has the speed from before, less what the handlebars took
	const [x, z] = hit ?
		[sin * speed + cos * slide - hit.x * struck * 0.75, cos * speed - sin * slide - hit.z * struck * 0.75] :
		[sin * struck, cos * struck];

	return {x: x * 0.75, y: Math.min(4, 1.2 + struck * 0.18), z: z * 0.75};
}
