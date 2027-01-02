// The camera behind the walking person's shoulder, as in GTA. It is drawn in where a wall or a ceiling is in the way

/** How far behind, in meters */
export const BoomOutdoors = 3.6;
export const BoomIndoors = 2.6;
const Shoulder = 0.35;
const Lift = 0.4;
const Step = 0.1;
/** Nearer than this, right behind the person may be better than over the shoulder */
const Close = 1.2;
/** Between two walls nearer than this to each other (less the camera's own room) the camera goes right behind (#910) */
const NarrowSpan = 1.2;
/** Indoors, with less room than this at the shoulder's side the camera moves over towards the other one: a wall right beside it
 * fills half the picture (#1189). The camera's own room is not counted */
const SideRoom = 0.7;
/** So fast, in meters per second */
const SideEase = 1.5;
/** Going up steps, the camera stays this much of their slope lower behind: the next flight hangs over it */
const ClimbShare = 0.6;
/** How fast it goes back out after a wall, in meters per second. Coming in is at once, or it would look through */
const EaseOut = 4;
/** Nearer than this the body would fill the screen, so it is not drawn */
export const HideBodyDistance = 0.8;

/** How far down the camera behind the person looks to start with. Through one's own eyes that is only the ground at the feet */
export const StandPitch = 15 * Math.PI / 180;

/**
 * One step of the look levelling out (or tilting back down) as the camera glides between the
 * shoulder and the own eyes: `deltaBlend` is how much of that glide this step covers, 1 for the
 * whole way. Coming into the eyes never tilts a level look up at the sky (#1319): a game that
 * starts the shoulder view nearly level, as being the zombie does, would otherwise end up
 * looking up by most of `StandPitch`. A look already aimed up stays where it is.
 * Radians, positive is down
 */
export function stepSwitchedPitch(pitch: number, deltaBlend: number): number {
	if (deltaBlend >= 0) {
		return pitch + deltaBlend * StandPitch;
	}

	return pitch <= 0 ? pitch : Math.max(0, pitch + deltaBlend * StandPitch);
}

/** Where to look after the switch, so that a level look stays one. Radians, positive is down */
export function getSwitchedPitch(pitch: number, isThirdPerson: boolean): number {
	return stepSwitchedPitch(pitch, isThirdPerson ? 1 : -1);
}

/** Steeper than this from behind the shoulder and the screen is nothing but ground, with no way ahead (#827) */
export const MaxBoomPitch = 30 * Math.PI / 180;

/** Holds the look down of the camera behind the person. Blend as for `stepViewBlend`: through the eyes, `own` is all of it */
export function limitPitch(pitch: number, blend: number, own: number): number {
	return Math.min(pitch, own + (MaxBoomPitch - own) * easeViewBlend(blend));
}

/** Seconds for the camera to glide between behind the shoulder and the person's own eyes, instead of jumping */
export const ViewSwitchSeconds = 0.4;

/** One step of that glide: blend 1 is behind the shoulder, 0 is through the eyes. Eased at both ends */
export function stepViewBlend(blend: number, isThirdPerson: boolean, deltaTime: number): number {
	const target = isThirdPerson ? 1 : 0;
	const step = deltaTime / ViewSwitchSeconds;
	const next = blend < target ? Math.min(target, blend + step) : Math.max(target, blend - step);

	return next;
}

export function easeViewBlend(blend: number): number {
	return blend * blend * (3 - 2 * blend);
}

export interface Boom {
	/** From the eyes to the camera */
	x: number;
	y: number;
	z: number;
	distance: number;
	/** How far over to the right it is */
	side: number;
}

/** How far over to the right the camera goes indoors: in the middle of what is narrow, over the other shoulder along a wall on the right */
export function getIndoorSide(right: number, left: number): number {
	const [near, far] = [Math.min(right, SideRoom), Math.min(left, SideRoom)];

	return Math.max(Shoulder * (2 * near / SideRoom - 1), (near - far) / 2, -Shoulder);
}

/** Walls close at both hands, as between two houses: looking along such a slit */
function isNarrow(
	eye: {x: number; y: number; z: number},
	yaw: number,
	isBlocked: (x: number, y: number, z: number) => boolean
): boolean {
	const [rightX, rightZ] = [-Math.sin(yaw), Math.cos(yaw)];
	let span = 0;

	for (const hand of [1, -1]) {
		let free = 0;

		while (!isBlocked(eye.x + rightX * hand * (free + Step), eye.y, eye.z + rightZ * hand * (free + Step))) {
			free += Step;
			span += Step;

			if (span > NarrowSpan) {
				return false;
			}
		}
	}

	return true;
}

export function getBoom(
	eye: {x: number; y: number; z: number},
	yaw: number,
	pitch: number,
	isBlocked: (x: number, y: number, z: number) => boolean,
	wanted: number,
	previous: number,
	deltaTime: number,
	/** How steeply the floor goes up ahead: 1 is as far up as forward, 0 is level or down */
	climb: number = 0,
	/** Tells whether a point of the line from the eyes to the camera is in something: a thin check, as the eyes may be near a wall */
	isCut: ((x: number, y: number, z: number) => boolean) | null = null,
	/** Where it was over to the side in the last frame, indoors. Null: it is there at once */
	previousSide: number | null = null
): Boom {
	// indoors the rooms have their own thin check of the line to the camera
	const narrow = !isCut && isNarrow(eye, yaw, isBlocked);
	const reach = Math.min(wanted, previous + EaseOut * deltaTime);
	const forward = [Math.cos(pitch) * Math.cos(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
	const right = [-Math.sin(yaw), Math.cos(yaw)];
	const at = (distance: number, side: number): [number, number, number] => [
		right[0] * side - forward[0] * distance,
		(distance > 0 ? Lift * Math.min(1, distance) : 0) - forward[1] * distance - climb * ClimbShare * distance,
		right[1] * side - forward[2] * distance
	];
	const isFree = ([x, y, z]: number[]): boolean => !isBlocked(eye.x + x, eye.y + y, eye.z + z);
	// in a slit the line to the camera is checked too, so that no corner comes between
	const cut = isCut ?? (narrow ? isBlocked : null);
	const isSeen = ([x, y, z]: number[]): boolean => {
		const steps = Math.ceil(Math.hypot(x, y, z) / Step);

		for (let i = 1; i < steps; i++) {
			if (cut(eye.x + x * i / steps, eye.y + y * i / steps, eye.z + z * i / steps)) {
				return false;
			}
		}

		return true;
	};
	const getDistance = (side: number): number => {
		let distance = 0;

		while (distance < reach) {
			const next = Math.min(reach, distance + Step);

			if (!isFree(at(next, side))) {
				break;
			}

			distance = next;
		}

		// an open door leaf may stand between the eyes and a camera that is itself in the clear (#772)
		while (cut && distance > 0 && !isSeen(at(distance, side))) {
			distance = Math.max(0, distance - Step);
		}

		return distance;
	};
	// The shoulder offset fades with the reach, or the last frame of the glide
	// into the eyes would snap sideways by the whole shoulder width
	let side = !narrow && isFree(at(0, Shoulder)) ? Shoulder * Math.min(1, reach) : 0;

	if (isCut) {
		const getRoom = (hand: number): number => {
			let room = 0;

			while (room < SideRoom && isFree(at(0, hand * (room + Step)))) {
				room += Step;
			}

			return room;
		};
		const [right, left] = [getRoom(1), getRoom(-1)];
		const most = SideEase * deltaTime;
		let best = getIndoorSide(right, left) * Math.min(1, reach);
		let farthest = getDistance(best);

		// a doorway or a piece of furniture behind one shoulder: in the middle or over the other one there may be room
		for (const other of farthest < Math.min(reach, Close) ? [0, Math.min(Shoulder, right), -Math.min(Shoulder, left)] : []) {
			const distance = getDistance(other);

			if (distance > farthest + Close / 2) {
				best = other;
				farthest = distance;
			}
		}

		// it glides over there, but never through what is beside the person
		side = previousSide === null ? best : Math.max(previousSide - most, Math.min(previousSide + most, best));
		side = Math.max(-left, Math.min(right, side));
	}

	let distance = getDistance(side);

	// On narrow stairs the shoulder's side may end at a wall while there is room right behind
	if (!isCut && side && distance < Math.min(reach, Close)) {
		const middle = getDistance(0);

		if (middle > distance + Close / 2) {
			side = 0;
			distance = middle;
		}
	}

	// looking across a slit, a camera over either shoulder may get farther back than one right behind
	for (const other of narrow ? [Shoulder, -Shoulder] : []) {
		const farther = isFree(at(0, other)) ? getDistance(other) : 0;

		if (farther > distance + Step) {
			side = other;
			distance = farther;
		}
	}

	const [x, y, z] = at(distance, side);

	return {x, y, z, distance, side};
}
