// Getting into a vehicle, driving it and getting out again (#309). Nothing here knows about this game: no imports, no drawing.
// It is meant to move to partmoor as it is; each game only says how big and how fast its vehicles are and where one sits.
// 自己寫 drive：這次工作拿不到 partmoor（403），搬過去之前先放這裡
//
// Ground plane x, z with y up, right-handed. `heading` 0 faces +z and turns towards +x (turning right makes it smaller).
// Sizes, speeds and places in a `VehicleSpec` are meters; `scale` is how many units of the world make a meter.

export interface VehicleSpec {
	length: number;
	width: number;
	/** Meters per second */
	maxSpeed: number;
	reverseSpeed: number;
	/** Meters per second per second */
	acceleration: number;
	braking: number;
	/** How fast it loses speed with nothing held */
	drag: number;
	/** Meters: the tightest circle */
	turnRadius: number;
	/** Meters per second per second to the side that the tyres hold: fast means wide turns */
	grip: number;
	/** Two wheels lean into a turn, at most this many radians. 0 for the rest */
	lean: number;
	/** The driver's eyes from the middle of the vehicle on the ground */
	eye: {left: number; up: number; forward: number};
	/** The camera behind: how far from the middle, and the height of the point it looks over */
	chase: {back: number; up: number};
}

export interface Pose {
	x: number;
	z: number;
	heading: number;
}

export interface DriveState extends Pose {
	/** Meters per second, negative backwards */
	speed: number;
	/** -1 full left to 1 full right, as the wheel is now */
	steer: number;
	/** Radians, positive to the right */
	lean: number;
	/** Meters run, backwards takes away: for wheels that turn */
	run: number;
}

export interface DriveInput {
	/** 1 is the pedal down, -1 brakes and then backs up */
	throttle: number;
	/** 1 is right */
	steer: number;
	handbrake: boolean;
}

/** How deep a circle at (x, z) of `radius`, both in world units, is in something solid. 0 when free */
export type Depth = (x: number, z: number, radius: number) => number;

/** Longer steps than this could jump through a wall, meters */
const Step = 0.25;
const SteerRate = 6;
const LeanRate = 5;
const Touch = 0.001;

export function createDriveState({x, z, heading}: Pose): DriveState {
	return {x, z, heading, speed: 0, steer: 0, lean: 0, run: 0};
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const towards = (value: number, target: number, step: number): number => (
	value < target ? Math.min(target, value + step) : Math.max(target, value - step)
);

/** A point of the vehicle in the world: `left` and `forward` meters from its middle */
export function getVehiclePoint({x, z, heading}: Pose, left: number, forward: number, scale: number): [number, number] {
	const sin = Math.sin(heading);
	const cos = Math.cos(heading);

	return [x + (sin * forward + cos * left) * scale, z + (cos * forward - sin * left) * scale];
}

/** Circles that cover the footprint, along the middle */
export function getFootprint(pose: Pose, {length, width}: VehicleSpec, scale: number): {x: number; z: number; radius: number}[] {
	const radius = width / 2;
	const reach = Math.max(0, length / 2 - radius);
	// neighbours overlap, or a pole could slip in between
	const count = Math.max(1, Math.ceil(2 * reach / radius) + 1);

	return Array.from({length: count}, (_, i) => {
		const forward = count === 1 ? 0 : -reach + 2 * reach * i / (count - 1);
		const [x, z] = getVehiclePoint(pose, 0, forward, scale);

		return {x, z, radius: radius * scale};
	});
}

function getDepth(pose: Pose, spec: VehicleSpec, scale: number, depth: Depth): number {
	return getFootprint(pose, spec, scale).reduce((sum, {x, z, radius}) => sum + depth(x, z, radius), 0);
}

function getSpeed(speed: number, {throttle, handbrake}: DriveInput, spec: VehicleSpec, seconds: number): number {
	if (handbrake) {
		return towards(speed, 0, spec.braking * seconds);
	}

	if (throttle > 0) {
		return speed < 0 ?
			towards(speed, 0, spec.braking * seconds) :
			towards(speed, spec.maxSpeed * throttle, spec.acceleration * seconds);
	}

	if (throttle < 0) {
		return speed > 0 ?
			towards(speed, 0, spec.braking * -throttle * seconds) :
			towards(speed, spec.reverseSpeed * throttle, spec.acceleration * seconds);
	}

	return towards(speed, 0, spec.drag * seconds);
}

/** One frame of driving. What is in the way stops the vehicle. @returns the speed it hit something with, meters per second, or 0 */
export function stepDrive(
	state: DriveState, input: DriveInput, spec: VehicleSpec, seconds: number, scale: number, depth: Depth
): number {
	state.speed = getSpeed(state.speed, input, spec, seconds);
	state.steer = towards(state.steer, clamp(input.steer, -1, 1), SteerRate * seconds);

	const radius = Math.max(spec.turnRadius, state.speed * state.speed / spec.grip);
	// radians of heading per meter run
	const curve = -state.steer / radius;
	const lean = spec.lean * state.steer * clamp(Math.abs(state.speed) / (spec.maxSpeed / 2), 0, 1);
	state.lean = towards(state.lean, lean, LeanRate * spec.lean * seconds);

	const distance = state.speed * seconds;
	const steps = Math.ceil(Math.abs(distance) / Step);
	let now = steps > 0 ? getDepth(state, spec, scale, depth) : 0;

	for (let i = 0; i < steps; i++) {
		const step = distance / steps;
		const heading = state.heading + curve * step;
		const middle = state.heading + curve * step / 2;
		const next = {x: state.x + Math.sin(middle) * step * scale, z: state.z + Math.cos(middle) * step * scale, heading};
		// Straight on when only the turn is in the way, such as a tail that would swing into a wall
		const straight = {
			x: state.x + Math.sin(state.heading) * step * scale,
			z: state.z + Math.cos(state.heading) * step * scale,
			heading: state.heading
		};
		let moved = false;

		for (const pose of [next, straight]) {
			const then = getDepth(pose, spec, scale, depth);

			// Not deeper than before: whoever starts against a wall can still drive away from it
			if (then <= now + Touch * scale) {
				Object.assign(state, pose);
				state.run += step;
				now = then;
				moved = true;
				break;
			}
		}

		if (!moved) {
			const hit = Math.abs(state.speed);
			state.speed = 0;

			return hit;
		}
	}

	return 0;
}

/** Meters from a point of the world to the side of the vehicle, 0 inside it */
export function getDistanceToVehicle(pose: Pose, {length, width}: VehicleSpec, x: number, z: number, scale: number): number {
	const dx = (x - pose.x) / scale;
	const dz = (z - pose.z) / scale;
	const forward = dx * Math.sin(pose.heading) + dz * Math.cos(pose.heading);
	const left = dx * Math.cos(pose.heading) - dz * Math.sin(pose.heading);

	return Math.hypot(Math.max(0, Math.abs(left) - width / 2), Math.max(0, Math.abs(forward) - length / 2));
}

/** The one of `vehicles` somebody at (x, z) can get into: the nearest within `reach` meters, or null */
export function findVehicle<T extends {pose: Pose; spec: VehicleSpec}>(
	vehicles: Iterable<T>, x: number, z: number, reach: number, scale: number
): T | null {
	let nearest: T = null;
	let least = reach;

	for (const vehicle of vehicles) {
		const distance = getDistanceToVehicle(vehicle.pose, vehicle.spec, x, z, scale);

		if (distance <= least) {
			least = distance;
			nearest = vehicle;
		}
	}

	return nearest;
}

/** Where the driver stands after getting out: on the left, or wherever there is room. Null when boxed in */
export function getExitSpot(
	pose: Pose, {length, width}: VehicleSpec, radius: number, scale: number, isFree: (x: number, z: number) => boolean
): [number, number] | null {
	const aside = width / 2 + radius + 0.15;
	const along = length / 2 + radius + 0.15;
	const spots = [
		[aside, 0], [-aside, 0], [aside, length / 3], [aside, -length / 3], [-aside, length / 3], [-aside, -length / 3],
		[0, -along], [0, along], [aside + 1, 0], [-aside - 1, 0], [0, -along - 1.5]
	];

	for (const [left, forward] of spots) {
		const spot = getVehiclePoint(pose, left, forward, scale);

		if (isFree(spot[0], spot[1])) {
			return spot;
		}
	}

	return null;
}

/** Keys as `KeyboardEvent.code` and a thumb stick (x right, y up, each -1 to 1) into what the driver does */
export function getDriveInput(keys: ReadonlySet<string>, stickX: number = 0, stickY: number = 0): DriveInput {
	const axis = (positive: string[], negative: string[]): number => (
		(positive.some(key => keys.has(key)) ? 1 : 0) - (negative.some(key => keys.has(key)) ? 1 : 0)
	);

	return {
		throttle: clamp(axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) + stickY, -1, 1),
		steer: clamp(axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) + stickX, -1, 1),
		handbrake: keys.has('Space')
	};
}

/** The driver's eyes in the world. `ground` is the height under the vehicle */
export function getDriverEye(pose: Pose, {eye}: VehicleSpec, ground: number, scale: number): {x: number; y: number; z: number} {
	const [x, z] = getVehiclePoint(pose, eye.left, eye.forward, scale);

	return {x, y: ground + eye.up * scale, z};
}

/**
 * The camera behind: over the middle of the vehicle and back along the way it looks, drawn in where something is in the way.
 * `yaw` and `pitch` of the camera: its forward is (cos yaw, ·, sin yaw) and positive pitch looks down
 */
export function getChaseCamera(
	{x, z}: Pose, {chase}: VehicleSpec, ground: number, yaw: number, pitch: number, scale: number,
	isBlocked: (x: number, y: number, z: number) => boolean
): {x: number; y: number; z: number; distance: number} {
	const at = (distance: number): {x: number; y: number; z: number; distance: number} => ({
		x: x - Math.cos(pitch) * Math.cos(yaw) * distance * scale,
		y: ground + (chase.up + Math.sin(pitch) * distance) * scale,
		z: z - Math.cos(pitch) * Math.sin(yaw) * distance * scale,
		distance
	});
	let distance = 0;

	while (distance < chase.back) {
		const next = Math.min(chase.back, distance + Step);
		const point = at(next);

		if (isBlocked(point.x, point.y, point.z)) {
			break;
		}

		distance = next;
	}

	return at(distance);
}

/** The camera's yaw when it looks where the vehicle goes */
export const getForwardYaw = (heading: number): number => Math.PI / 2 - heading;
