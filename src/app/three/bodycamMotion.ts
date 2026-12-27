// How a camera strapped to the chest moves (#403): sways with the steps, leans into turns, jolts at a shot and at a sudden stop.
// 自己寫 shake：partmoor 沒有鏡頭晃動。Only the picture moves; where one aims does not.

/** A longer move in one frame is a jump to another place, in meters */
const MaxStep = 5;
const Stride = 1.5;
const Stiffness = 220;
const Damping = 16;
/** Exposure: seconds to get most of the way there (about 0.8 s to look right again) */
const Adapt = 0.3;

/** Motion blur: seconds the shutter stays open, and radians a frame may smear at most */
const Shutter = 0.014;
const MostSmear = 0.06;
/** Of the usual view (as a tangent) that is left to a living person on foot: a longer lens, far things stand closer behind near ones */
const LongLens = 0.85;

const clamp = (value: number, most: number): number => Math.max(-most, Math.min(most, value));

export class BodycamMotion {
	public x = 0;
	public y = 0;
	public roll = 0;
	/** Radians the view turns while the shutter is open: to the right, and up */
	public smear = 0;
	public smearUp = 0;
	private last: {x: number; z: number; yaw: number; pitch: number} = null;
	private phase = 0;
	private speed = 0;
	private lean = 0;
	private spring = 0;
	private velocity = 0;
	private wasShot = false;

	public reset(): void {
		this.x = this.y = this.roll = this.smear = this.smearUp = 0;
		this.phase = this.speed = this.lean = this.spring = this.velocity = 0;
		this.last = null;
		this.wasShot = false;
	}

	public update(deltaTime: number, x: number, z: number, yaw: number, isShot: boolean, pitch: number = 0): void {
		const last = this.last;
		this.last = {x, z, yaw, pitch};
		const dt = Math.min(deltaTime, 0.05);

		if (!last || dt <= 0) {
			this.wasShot = isShot;
			return;
		}

		const step = Math.hypot(x - last.x, z - last.z);
		const moved = step < MaxStep ? step : 0;
		const turned = Math.atan2(Math.sin(yaw - last.yaw), Math.cos(yaw - last.yaw));
		const ease = 1 - Math.exp(-10 * dt);
		const speed = this.speed + (moved / deltaTime - this.speed) * ease;

		// losing speed fast throws the camera forward
		this.velocity += Math.max(0, this.speed - speed) * 0.05;
		this.speed = speed;

		if (isShot && !this.wasShot) {
			this.velocity -= 0.35;
		}

		this.wasShot = isShot;
		this.velocity += (-Stiffness * this.spring - Damping * this.velocity) * dt;
		this.spring += this.velocity * dt;
		this.phase = (this.phase + moved / Stride * Math.PI) % (Math.PI * 2);
		this.lean += (clamp(turned / dt * 0.008, 0.03) - this.lean) * ease;

		const amount = Math.min(this.speed / 2.5, 1.5);

		this.x = Math.sin(this.phase) * 0.006 * amount;
		this.y = Math.sin(this.phase * 2) * 0.004 * amount + clamp(this.spring, 0.03);
		this.roll = Math.sin(this.phase) * 0.009 * amount + this.lean;

		// the mouse comes in jumps: a little of the last frame evens them out
		const open = Math.min(Shutter, deltaTime) / deltaTime;
		const even = 1 - Math.exp(-40 * dt);

		this.smear += (clamp(turned * open, MostSmear) - this.smear) * even;
		this.smearUp += (clamp((pitch - last.pitch) * open, MostSmear) - this.smearUp) * even;
	}
}

/**
 * How bright the camera takes the picture. Coming out of a house it is too bright for a moment, going in too dark.
 * `daylight` is the height of the sun: below 0 there is little difference.
 */
export function stepExposure(gain: number, wasIndoors: boolean, isIndoors: boolean, daylight: number, deltaTime: number): number {
	if (wasIndoors !== null && wasIndoors !== isIndoors) {
		const much = 0.25 + 0.75 * Math.max(0, Math.min(1, daylight * 3));

		return isIndoors ? 1 - 0.55 * much : 1 + 1.3 * much;
	}

	return 1 + (gain - 1) * Math.exp(-deltaTime / Adapt);
}

/**
 * Whose eyes (#409): the fisheye body-camera lens is the zombie's, a living person's eyes do not bend.
 * Playing as a zombie is the second version; until then `?zombie` (or `?as=zombie`) shows that picture.
 */
export function isZombieView(search: string): boolean {
	const query = new URLSearchParams(search);

	return query.has('zombie') || query.get('as') === 'zombie';
}

/** Vertical field of view in degrees for a person on foot, `share` of the way from the usual one to the long lens */
export function getLongLensFov(fov: number, share: number): number {
	const half = Math.tan(fov * Math.PI / 360) * (1 - (1 - LongLens) * share);

	return Math.atan(half) * 360 / Math.PI;
}

/** How much of the lens is on: 1 through a zombie's eyes, 0 through a living person's */
export function lensAmount(isZombie: boolean): number {
	return isZombie ? 1 : 0;
}
