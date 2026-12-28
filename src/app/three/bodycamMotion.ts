// How the picture moves and what is done to it, through a living person's eyes and through a zombie's (#403, #409, #566).
// 自己寫 shake：partmoor 沒有鏡頭晃動。Only the picture moves; where one aims does not.

/** How the picture moves on foot, of half the picture's diagonal at walking pace; angles in radians */
export interface ViewMotion {
	/** Left and right with every two steps */
	sway: number;
	/** Up and down with every step */
	bob: number;
	/** Tilting from one foot to the other */
	roll: number;
	/** Tilting into a turn, at most */
	lean: number;
	/** The kick of a shot, and of losing 1 m/s at once */
	shot: number;
	stop: number;
}

/** What a full-screen pass does to the finished picture */
export interface ViewPicture {
	/** How strongly the lens bends, how far red and blue part (of the picture), how dark the rim gets */
	bend: number;
	fringe: number;
	shade: number;
	/** Grain in the dark, and how much the camera's own sharpening adds */
	grain: number;
	sharpen: number;
	/** Of the motion blur the shutter gives */
	blur: number;
}

export interface ViewStyle {
	motion: ViewMotion;
	/** null leaves the picture as it was drawn: no pass at all */
	picture: ViewPicture | null;
}

/** A camera strapped to the chest is the zombie's; a living person sees plainly, which is easier on the eyes and on a phone */
export const ViewStyles: Record<'living' | 'zombie', ViewStyle> = {
	living: {
		motion: {sway: 0, bob: 0.0015, roll: 0, lean: 0, shot: 0.35, stop: 0.015},
		picture: null
	},
	zombie: {
		motion: {sway: 0.006, bob: 0.004, roll: 0.009, lean: 0.03, shot: 0.35, stop: 0.05},
		picture: {bend: 0.32, fringe: 0.014, shade: 0.93, grain: 0.09, sharpen: 0.3, blur: 1}
	}
};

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

	public constructor(private readonly style: ViewMotion) {
	}

	public reset(): void {
		this.x = this.y = this.roll = this.smear = this.smearUp = 0;
		this.phase = this.speed = this.lean = this.spring = this.velocity = 0;
		this.last = null;
		this.wasShot = false;
	}

	public update(deltaTime: number, x: number, z: number, yaw: number, isShot: boolean, pitch: number = 0): void {
		const {last, style} = this;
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
		this.velocity += Math.max(0, this.speed - speed) * style.stop;
		this.speed = speed;

		if (isShot && !this.wasShot) {
			this.velocity -= style.shot;
		}

		this.wasShot = isShot;
		this.velocity += (-Stiffness * this.spring - Damping * this.velocity) * dt;
		this.spring += this.velocity * dt;
		this.phase = (this.phase + moved / Stride * Math.PI) % (Math.PI * 2);
		this.lean += (clamp(turned / dt * 0.008, style.lean) - this.lean) * ease;

		const amount = Math.min(this.speed / 2.5, 1.5);

		this.x = Math.sin(this.phase) * style.sway * amount;
		this.y = Math.sin(this.phase * 2) * style.bob * amount + clamp(this.spring, 0.03);
		this.roll = Math.sin(this.phase) * style.roll * amount + this.lean;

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

/**
 * Radians the eyes turn up to move the picture as `y` says (half diagonals, more is a picture that moves up), for a picture
 * that is not drawn a second time. `fov` is the vertical one, in degrees
 */
export function getEyePitch(y: number, fov: number, aspect: number): number {
	return -Math.atan(y * Math.hypot(1, aspect) * Math.tan(fov * Math.PI / 360));
}
