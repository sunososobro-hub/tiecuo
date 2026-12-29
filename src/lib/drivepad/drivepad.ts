// The controls of a car on a phone held sideways (#840): a slider under the left thumb that steers, two pedals under
// the right one. What they make is a steer of -1..1, a throttle and a handbrake; nothing here knows any game. Styles:
// drivepad.scss. Made to be moved into partmoor as it is (presses come from partmoor's `buttons`, handed in)
// 自己寫 drivepad：做這張時沒有 partmoor 的寫入權限，之後原樣搬過去

export interface DriveInput {
	throttle: number;
	steer: number;
	handbrake: boolean;
}

export type Pedal = 'gas' | 'brake';

/** Slower than this is standing, metres per second */
const Standing = 0.4;
/** Nearer the middle of the slider than this share of its half is straight ahead */
const DeadZone = 0.08;
/** Turned at least this far, braking slides the car round: a small correction does not */
const SlideSteer = 0.5;

/** The steer of a thumb at `x` on a slider from `left`, `width` wide, whose knob is `knob` wide: -1..1 */
export function getSliderSteer(x: number, left: number, width: number, knob: number): number {
	const travel = (width - knob) / 2;

	if (!(travel > 0)) {
		return 0;
	}

	const away = Math.max(-1, Math.min(1, (x - left - width / 2) / travel));

	return Math.abs(away) <= DeadZone ? 0 : Math.sign(away) * (Math.abs(away) - DeadZone) / (1 - DeadZone);
}

/**
 * Which pedal a thumb is on that came down on `from` and slid to `x`: it goes left to the brake and back without being
 * lifted. Only sideways counts, a thumb moves in a bow; between the two it stays on the one it had
 */
export const slidePedal = (from: Pedal, x: number, gas: {left: number}, brake: {right: number}): Pedal => (
	x <= brake.right ? 'brake' : x >= gas.left ? 'gas' : from
);

/** The car goes while the gas is held; one tap on the brake and it stops. Pressed after that it goes backwards */
export class Pedals {
	/** By the button a finger came down on: the pedal it is on now */
	private readonly fingers = new Map<Pedal, Pedal>();
	private brake: 'off' | 'stopping' | 'reverse' = 'off';
	private steer: number = 0;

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

	/** -1 all the way left, 1 all the way right; 0 once the thumb is off */
	public turn(steer: number): void {
		this.steer = steer;
	}

	public release(): void {
		this.fingers.clear();
		this.steer = 0;
		this.brake = 'off';
	}

	/** @param speed metres per second, negative backwards */
	public step(speed: number): DriveInput {
		if (this.brake === 'stopping' && speed <= Standing) {
			this.brake = 'off';
		}

		const isBraking = this.isHeld('brake');

		return {
			// both held: the brake, and standing still after it
			throttle: this.brake !== 'off' ? -1 : this.isHeld('gas') && !isBraking ? 1 : 0,
			steer: this.steer,
			// braking in a bend slides the car round
			handbrake: isBraking && this.brake === 'stopping' && Math.abs(this.steer) >= SlideSteer
		};
	}
}

/** partmoor's `press` (buttons), or anything that follows one finger on an element the same way */
export type Press = (element: HTMLElement, on: {
	down?: (at: {x: number}) => void;
	move?: (dx: number, dy: number, at: {x: number}) => void;
	up?: () => void;
}) => unknown;

export interface DrivePadOptions {
	root: HTMLElement;
	press: Press;
	/** Metres per second, negative backwards */
	speed: () => number;
	/** Class names of drivepad.scss */
	styles: Readonly<Record<string, string>>;
	labels?: {wheel: string; gas: string; brake: string};
}

const arrow = (path: string): string => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;

/** The slider and the pedals. The game places `wheel`, `gas` and `brake`, and each frame asks `step` */
export class DrivePad {
	public readonly wheel = document.createElement('div');
	public readonly gas = document.createElement('button');
	public readonly brake = document.createElement('button');
	private readonly knob = document.createElement('div');
	private readonly pedals: Pedals = new Pedals();

	public constructor({root, press, speed, styles, labels = {wheel: '方向', gas: '油門', brake: '煞車'}}: DrivePadOptions) {
		this.wheel.className = styles.wheel;
		this.wheel.innerHTML = arrow('M15 5l-8 7 8 7z') + arrow('M9 5l8 7-8 7z');
		this.wheel.setAttribute('role', 'slider');
		this.wheel.setAttribute('aria-label', labels.wheel);
		this.knob.className = styles.knob;
		this.wheel.append(this.knob);

		const turn = (x: number): void => {
			const {left, width} = this.wheel.getBoundingClientRect();
			const steer = getSliderSteer(x, left, width, this.knob.offsetWidth);

			this.pedals.turn(steer);
			this.show(steer);
		};
		press(this.wheel, {
			down: ({x}) => turn(x),
			move: (dx, dy, {x}) => turn(x),
			up: () => {
				this.pedals.turn(0);
				this.show(0);
			}
		});

		for (const pedal of ['gas', 'brake'] as const) {
			const button = this[pedal];
			button.className = `${styles.pedal} ${styles[pedal]}`;
			button.textContent = labels[pedal];
			press(button, {
				down: () => this.pedals.press(pedal, speed()),
				move: (dx, dy, {x}) => this.pedals.slide(
					pedal, x, this.gas.getBoundingClientRect(), this.brake.getBoundingClientRect(), speed()
				),
				up: () => this.pedals.lift(pedal)
			});
		}

		for (const [name, element] of Object.entries({wheel: this.wheel, gas: this.gas, brake: this.brake})) {
			element.dataset.phone = name;
		}

		this.show(0);
		root.append(this.wheel, this.gas, this.brake);
	}

	private show(steer: number): void {
		this.wheel.style.setProperty('--steer', String(steer));
		this.wheel.setAttribute('aria-valuemin', '-100');
		this.wheel.setAttribute('aria-valuemax', '100');
		this.wheel.setAttribute('aria-valuenow', String(Math.round(steer * 100)));
	}

	/** Lets go of everything: nobody hears a finger lifted from a page that is not in front */
	public release(): void {
		this.pedals.release();
		this.show(0);
	}

	/** @param pressed the class of a pedal a thumb is on */
	public step(speed: number, pressed: string): DriveInput {
		for (const pedal of ['gas', 'brake'] as const) {
			this[pedal].classList.toggle(pressed, this.pedals.isHeld(pedal));
		}

		return this.pedals.step(speed);
	}
}
