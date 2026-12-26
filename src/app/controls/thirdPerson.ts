// The camera behind the walking person's shoulder, as in GTA. It is drawn in where a wall or a ceiling is in the way

/** How far behind, in meters */
export const BoomOutdoors = 3.6;
export const BoomIndoors = 2.6;
const Shoulder = 0.35;
const Lift = 0.4;
const Step = 0.1;
/** How fast it goes back out after a wall, in meters per second. Coming in is at once, or it would look through */
const EaseOut = 4;
/** Nearer than this the body would fill the screen, so it is not drawn */
export const HideBodyDistance = 0.8;

/** How far down the camera behind the person looks to start with. Through one's own eyes that is only the ground at the feet */
export const StandPitch = 15 * Math.PI / 180;

/** Where to look after the switch, so that a level look stays one. Radians, positive is down */
export function getSwitchedPitch(pitch: number, isThirdPerson: boolean): number {
	return pitch + (isThirdPerson ? StandPitch : -StandPitch);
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
}

export function getBoom(
	eye: {x: number; y: number; z: number},
	yaw: number,
	pitch: number,
	isBlocked: (x: number, y: number, z: number) => boolean,
	wanted: number,
	previous: number,
	deltaTime: number
): Boom {
	const reach = Math.min(wanted, previous + EaseOut * deltaTime);
	const forward = [Math.cos(pitch) * Math.cos(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
	const right = [-Math.sin(yaw), Math.cos(yaw)];
	const at = (distance: number, side: number): [number, number, number] => [
		right[0] * side - forward[0] * distance,
		(distance > 0 ? Lift * Math.min(1, distance) : 0) - forward[1] * distance,
		right[1] * side - forward[2] * distance
	];
	const isFree = ([x, y, z]: number[]): boolean => !isBlocked(eye.x + x, eye.y + y, eye.z + z);
	// The shoulder offset fades with the reach, or the last frame of the glide
	// into the eyes would snap sideways by the whole shoulder width
	const side = isFree(at(0, Shoulder)) ? Shoulder * Math.min(1, reach) : 0;
	let distance = 0;

	while (distance < reach) {
		const next = Math.min(reach, distance + Step);

		if (!isFree(at(next, side))) {
			break;
		}

		distance = next;
	}

	const [x, y, z] = at(distance, side);

	return {x, y, z, distance};
}
