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
	const side = isFree(at(0, Shoulder)) ? Shoulder : 0;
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
