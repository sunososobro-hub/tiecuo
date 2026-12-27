// The controls of a shooting game on a phone held sideways (#573): where every button is, which of the things one can do
// gets the one free place beside the trigger, a run that goes on by itself, and the pedals of a car. Numbers only: no
// drawing, nothing of this game's rules.
// 自己寫 phoneControls：這次排程拿不到 partmoor 倉庫，之後搬成 partmoor 零件（疊在 `buttons`、`input` 上）

/** The middle as a part of the screen inside the notch and the home bar; the size as a part of its height, within pixels */
export interface Spot {
	x: number;
	y: number;
	size: number;
	min: number;
	max: number;
}

/** `near` gives the middle of its right edge instead: its words are of any length and grow to the left */
export const PhoneLayout = {
	stick: {x: 0.115, y: 0.72, size: 0.22, min: 72, max: 120},
	fire: {x: 0.885, y: 0.74, size: 0.2, min: 64, max: 104},
	near: {x: 0.815, y: 0.74, size: 0.16, min: 56, max: 72},
	left: {x: 0.08, y: 0.76, size: 0.2, min: 64, max: 96},
	right: {x: 0.215, y: 0.76, size: 0.2, min: 64, max: 96},
	gas: {x: 0.885, y: 0.74, size: 0.22, min: 72, max: 110},
	brake: {x: 0.755, y: 0.82, size: 0.16, min: 56, max: 80},
	/** Out of a car that has slowed down */
	leave: {x: 0.815, y: 0.5, size: 0.16, min: 56, max: 72}
} satisfies Record<string, Spot>;

export type PhoneButton = keyof typeof PhoneLayout;

/** The widest `near` may get, as a part of the width: the middle of the picture stays free */
export const NearWidth = 0.15;

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export function getBox(name: PhoneButton, width: number, height: number): Box {
	const {x, y, size, min, max} = PhoneLayout[name];
	const across = Math.min(max, Math.max(min, size * height));
	const isPill = name === 'near' || name === 'leave';
	const wide = isPill ? Math.max(across, NearWidth * width) : across;
	const left = x * width - (isPill ? wide : wide / 2);
	const top = y * height - across / 2;

	return {left, top, right: left + wide, bottom: top + across};
}

/** Which of what can be done now stands beside the trigger: the first of `order`. The rest is behind the three dots */
export const pickNear = (shown: readonly string[], order: readonly string[]): string | null => (
	order.find(key => shown.includes(key)) ?? null
);

/** Pushed far ahead and let go there: the run goes on without the thumb. Pixels, y is down */
export const locksRun = (dx: number, dy: number, radius: number): boolean => (
	-dy >= radius * 2.1 && Math.abs(dx) <= -dy * 0.5
);

/** A tap turns the wheel this far at once, and holding it goes all the way in so many seconds */
const FirstSteer = 0.4;
const FullSteerAfter = 0.7;
/** Slower than this is standing, metres per second */
const Standing = 0.4;

export interface DriveInput {
	throttle: number;
	steer: number;
	handbrake: boolean;
}

/** One tap on the gas and the car goes on; one on the brake and it stops. Held after that it goes backwards */
export class Pedals {
	private isGoing: boolean = false;
	private brake: 'off' | 'stopping' | 'reverse' = 'off';
	private isBrakeHeld: boolean = false;
	private readonly held = {left: false, right: false};
	private turning: number = 0;
	private turnedFor: number = 0;

	public get isCruising(): boolean {
		return this.isGoing;
	}

	public pressGas(): void {
		this.isGoing = !this.isGoing;
		this.brake = 'off';
	}

	public pressBrake(isDown: boolean, speed: number): void {
		this.isBrakeHeld = isDown;

		if (isDown) {
			this.isGoing = false;
			this.brake = speed > Standing ? 'stopping' : 'reverse';
		} else if (this.brake === 'reverse') {
			this.brake = 'off';
		}
	}

	public pressSteer(side: 'left' | 'right', isDown: boolean): void {
		this.held[side] = isDown;
	}

	public release(): void {
		this.isGoing = this.isBrakeHeld = this.held.left = this.held.right = false;
		this.brake = 'off';
	}

	/** @param speed metres per second, negative backwards */
	public step(seconds: number, speed: number): DriveInput {
		const turning = Number(this.held.right) - Number(this.held.left);
		this.turnedFor = turning !== 0 && turning === this.turning ? this.turnedFor + seconds : 0;
		this.turning = turning;

		if (this.brake === 'stopping' && speed <= Standing) {
			this.brake = 'off';
		}

		return {
			throttle: this.brake !== 'off' ? -1 : this.isGoing ? 1 : 0,
			steer: turning * Math.min(1, FirstSteer + (1 - FirstSteer) * this.turnedFor / FullSteerAfter),
			// braking in a bend slides the car round
			handbrake: this.isBrakeHeld && this.brake === 'stopping' && turning !== 0
		};
	}
}
