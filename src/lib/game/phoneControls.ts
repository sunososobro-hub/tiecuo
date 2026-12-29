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
	/** Pushing the dead off (#743): above the trigger, only while one is close */
	push: {x: 0.885, y: 0.5, size: 0.16, min: 56, max: 72},
	/** The tongue of the one who plays the dead (#788): below and beside the bite, only while somebody is in reach */
	tongue: {x: 0.745, y: 0.91, size: 0.135, min: 48, max: 64},
	/** The hunter's eye of the dead (#811): high above the trigger */
	eye: {x: 0.885, y: 0.28, size: 0.16, min: 56, max: 72},
	/** One of the dead at a door and a piece to search (#815): the second one stands above the wall's button */
	search: {x: 0.815, y: 0.26, size: 0.16, min: 56, max: 72},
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
	const isPill = name === 'near' || name === 'leave' || name === 'search';
	const wide = isPill ? Math.max(across, NearWidth * width) : across;
	const left = x * width - (isPill ? wide : wide / 2);
	const top = y * height - across / 2;

	return {left, top, right: left + wide, bottom: top + across};
}

/** Which of what can be done now stands beside the trigger: the first of `order`. The rest is behind the three dots */
export const pickNear = (shown: readonly string[], order: readonly string[]): string | null => (
	order.find(key => shown.includes(key)) ?? null
);

/**
 * The buttons with a place of their own: the trigger, the tongue (#788), the push (#743), and for one of the dead the way down and the
 * wall. The wall must not take the place beside the trigger: a door in reach belongs there (#810)
 */
export const getOwnPlace = (key: string, isDead: boolean): 'fire' | 'tongue' | 'push' | 'leave' | 'eye' | null => (
	key === 'fire' ? 'fire' : isDead && key === 'T' ? 'tongue' : key === 'K' || isDead && (key === 'Z' || key === 'Q') ? 'push' :
		isDead && key === 'G' ? 'leave' : isDead && key === 'R' ? 'eye' : null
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

export type Pedal = 'gas' | 'brake';

/**
 * Which pedal a thumb is on that came down on `from` and slid to `x` (#613): it goes left to the brake and back without
 * being lifted. Only sideways counts, a thumb moves in a bow; between the two it stays on the one it had
 */
export const slidePedal = (from: Pedal, x: number, gas: {left: number}, brake: {right: number}): Pedal => (
	x <= brake.right ? 'brake' : x >= gas.left ? 'gas' : from
);

/** The car goes while the gas is held (#613); one tap on the brake and it stops. Pressed after that it goes backwards */
export class Pedals {
	/** By the button a finger came down on: the pedal it is on now */
	private readonly fingers = new Map<Pedal, Pedal>();
	private brake: 'off' | 'stopping' | 'reverse' = 'off';
	private readonly held = {left: false, right: false};
	private turning: number = 0;
	private turnedFor: number = 0;

	public isHeld(pedal: Pedal): boolean {
		return [...this.fingers.values()].includes(pedal);
	}

	/** @param finger the button it came down on, @param speed metres per second */
	public press(finger: Pedal, speed: number): void {
		this.put(finger, finger, speed);
	}

	/** The finger slid. One that was let go of meanwhile (`release`) has to come down again */
	public slide(finger: Pedal, x: number, gas: {left: number}, brake: {right: number}, speed: number): void {
		const on = this.fingers.get(finger);

		if (on) {
			this.put(finger, slidePedal(on, x, gas, brake), speed);
		}
	}

	public lift(finger: Pedal): void {
		this.put(finger, null, 0);
	}

	private put(finger: Pedal, pedal: Pedal | null, speed: number): void {
		const wasBraking = this.isHeld('brake');

		if (pedal) {
			this.fingers.set(finger, pedal);
		} else {
			this.fingers.delete(finger);
		}

		const isBraking = this.isHeld('brake');

		if (isBraking && !wasBraking) {
			this.brake = speed > Standing ? 'stopping' : 'reverse';
		} else if (!isBraking && (this.brake === 'reverse' || this.isHeld('gas'))) {
			this.brake = 'off';
		}
	}

	public pressSteer(side: 'left' | 'right', isDown: boolean): void {
		this.held[side] = isDown;
	}

	public release(): void {
		this.fingers.clear();
		this.held.left = this.held.right = false;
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

		const isBraking = this.isHeld('brake');

		return {
			// both held: the brake, and standing still after it
			throttle: this.brake !== 'off' ? -1 : this.isHeld('gas') && !isBraking ? 1 : 0,
			steer: turning * Math.min(1, FirstSteer + (1 - FirstSteer) * this.turnedFor / FullSteerAfter),
			// braking in a bend slides the car round
			handbrake: isBraking && this.brake === 'stopping' && turning !== 0
		};
	}
}
