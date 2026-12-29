import '../../../partmoor/screen.js';
import '../../../partmoor/buttons.js';
import System from "../System";
import ControlsSystem from "./ControlsSystem";
import Menu from "../menu/menuState";
import {isHudHidden} from "../firstVersion";
import getActionDock from "../world/story/ActionDock";
import {NearWidth, Pedal, Pedals, PhoneButton, PhoneLayout, pickNear} from "../../lib/game/phoneControls";
import styles from '../world/story/PhoneHud.scss';

/** What belongs to something in front of the player, the most pressing first; everything else is behind the three dots */
const NearKeys = ['E', 'J', 'O', 'I', 'T', 'Y', 'B', 'U'];
/** One of the dead (#770): the wall comes before the rest, and the way down has the push button's place */
const DeadNearKeys = ['G', ...NearKeys];
/** One gets out of a car slower than this, metres per second */
const LeaveSpeed = 3;

const icon = (path: string): string => (
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
);
const Icons = {
	view: icon('<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>'),
	more: icon('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4"/>'),
	left: icon('<path d="M15 5l-8 7 8 7z" fill="currentColor"/>'),
	right: icon('<path d="M9 5l8 7-8 7z" fill="currentColor"/>'),
	gas: icon('<path d="M6 12l6-6 6 6M6 18l6-6 6 6"/>'),
	brake: icon('<path d="M8 6v12M16 6v12" stroke-width="4"/>')
};

/**
 * The screen of a phone held sideways (#573): the left thumb walks, the right one fires. The buttons of what one can do
 * stay the dock's; here they are only given their places. A computer has none of this
 */
export default class PhoneHudSystem extends System {
	private readonly root = document.createElement('div');
	private readonly pedals: Pedals = new Pedals();
	private speed: number = 0;
	private isMoreOpen: boolean = false;
	private isOn: boolean = false;
	private readonly pedalButtons: Record<Pedal, HTMLButtonElement> = {gas: null, brake: null};

	public postInit(): void {
		if (!isHudHidden) {
			return;
		}

		const screen = Partmoor.createScreen({onChange: () => this.setOn(screen.kind !== 'computer')});
		this.root.className = styles.root;
		document.documentElement.style.setProperty('--near-width', String(NearWidth));

		const controls = this.systemManager.getSystem(ControlsSystem);
		this.create('view', '換視角', {up: () => controls.toggleThirdPerson()});
		this.create('more', '更多', {up: () => this.openMore(!this.isMoreOpen)});

		for (const side of ['left', 'right'] as const) {
			this.create(side, side === 'left' ? '左轉' : '右轉', {
				down: () => this.pedals.pressSteer(side, true), up: () => this.pedals.pressSteer(side, false)
			}, side);
		}

		for (const pedal of ['gas', 'brake'] as const) {
			this.pedalButtons[pedal] = this.create(pedal, pedal === 'gas' ? '油門' : '煞車', {
				down: () => this.pedals.press(pedal, this.speed),
				move: x => this.slide(pedal, x),
				up: () => this.pedals.lift(pedal)
			}, pedal);
		}

		// nobody hears a finger lifted from a page that is not in front: the car would go on by itself
		const release = (): void => this.pedals.release();
		window.addEventListener('blur', release);
		document.addEventListener('visibilitychange', release);

		const stick = document.createElement('div');
		stick.className = `${styles.spot} ${styles.stick}`;
		this.root.append(stick);
		PhoneHudSystem.place(stick, 'stick');
		document.body.append(this.root);
		Partmoor.guardTouch([this.root], {during: 'walking'});

		// a tap anywhere puts the list away, after the button under it was heard; the volume (P) may take several
		window.addEventListener('pointerup', e => {
			if (this.isMoreOpen && !(e.target as Element).closest?.('[data-phone=more], [data-action=P]')) {
				setTimeout(() => this.openMore(false));
			}
		}, true);

		this.setOn(screen.kind !== 'computer');
	}

	private static place(element: HTMLElement, name: PhoneButton): void {
		const {x, y, size, min, max} = PhoneLayout[name];

		for (const [key, value] of Object.entries({x, y, size, min: `${min}px`, max: `${max}px`})) {
			element.style.setProperty(`--${key}`, String(value));
		}
	}

	/** The thumb goes from one pedal to the other without being lifted (#613) */
	private slide(finger: Pedal, x: number): void {
		const {gas, brake} = this.pedalButtons;

		this.pedals.slide(finger, x, gas.getBoundingClientRect(), brake.getBoundingClientRect(), this.speed);
	}

	private create(name: keyof typeof Icons, label: string, on: {down?: () => void; move?: (x: number) => void; up?: () => void}, spot?: PhoneButton): HTMLButtonElement {
		const button = document.createElement('button');
		button.innerHTML = Icons[name];
		button.dataset.phone = name;
		button.setAttribute('aria-label', label);
		button.className = spot ? `${styles.button} ${styles.spot}` : `${styles.button} ${styles.corner}`;

		if (spot) {
			PhoneHudSystem.place(button, spot);
		}

		// not `click`: phones send none for a second finger
		Partmoor.press(button, {down: () => on.down?.(), move: (dx, dy, {x}) => on.move?.(x), up: () => on.up?.()});
		this.root.append(button);

		return button;
	}

	private setOn(isOn: boolean): void {
		this.isOn = isOn;
		document.documentElement.classList.toggle('phone-hud', isOn);
	}

	private openMore(isOpen: boolean): void {
		this.isMoreOpen = isOpen;
		getActionDock().setMoreOpen(isOpen);
	}

	public update(deltaTime: number): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const ride = this.isOn ? controls.ride : null;
		const isWalking = this.isOn && !Menu.open && controls.walkState === 'walking';
		const mode = !isWalking ? 'off' : ride ? 'drive' : controls.isStickUsed ? 'moving' : 'walk';

		if (this.root.dataset.mode !== mode) {
			this.root.dataset.mode = mode;
		}

		if (!isWalking) {
			this.pedals.release();
		}

		if (ride) {
			this.speed = ride.state.speed;
			controls.setPads(this.pedals.step(deltaTime || 0, this.speed));
		} else {
			this.pedals.release();
			controls.setPads(null);
		}

		for (const pedal of ['gas', 'brake'] as const) {
			this.pedalButtons[pedal]?.classList.toggle(styles.on, this.pedals.isHeld(pedal));
		}

		if (!isWalking) {
			return;
		}

		const dock = getActionDock();

		// a car has no crouching
		dock.show('C', ride ? null : controls.isCrouchToggled ? '站起來' : '蹲下', () => controls.setCrouchToggled(!controls.isCrouchToggled));

		const isDead = document.documentElement.classList.contains('is-infect');
		const near = ride ? (Math.abs(this.speed) < LeaveSpeed ? 'E' : null) : pickNear(dock.shown, isDead ? DeadNearKeys : NearKeys);

		for (const key of dock.shown) {
			// the trigger, the tongue (#788) and the push (#743) have places of their own
			const own = key === 'fire' ? 'fire' : key === 'Q' ? 'tongue' : key === 'K' || isDead && key === 'Z' ? 'push' : null;
			dock.place(key, own ?? (key === near ? (ride ? 'leave' : 'near') : ride && key === 'E' ? 'none' : 'more'),
				button => PhoneHudSystem.place(button, own ?? (ride ? 'leave' : 'near')));
		}
	}
}
