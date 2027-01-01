import '../../../partmoor/screen.js';
import '../../../partmoor/buttons.js';
import System from "../System";
import ControlsSystem from "./ControlsSystem";
import Menu from "../menu/menuState";
import {isHudHidden} from "../firstVersion";
import getActionDock from "../world/story/ActionDock";
import {getOwnPlace, NearWidth, PhoneButton, PhoneLayout, pickNear} from "../../lib/game/phoneControls";
import {DrivePad} from "../../lib/drivepad/drivepad";
import padStyles from '../../lib/drivepad/drivepad.scss';
import styles from '../world/story/PhoneHud.scss';
import {pressed} from '~/app/playStats';

/** What belongs to something in front of the player, the most pressing first; everything else is behind the three dots */
const NearKeys = ['Space', 'E', 'J', 'O', 'I', 'T', 'Y', 'B', 'U'];
/** One gets out of a car slower than this, metres per second */
const LeaveSpeed = 3;

const icon = (path: string): string => (
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
);
const Icons = {
	more: icon('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4"/>')
};

/**
 * The screen of a phone held sideways (#573): the left thumb walks, the right one fires; in a car
 * the left one steers and the right one works the pedals (#840). The buttons of what one can do
 * stay the dock's; here they are only given their places. A computer has none of this
 */
export default class PhoneHudSystem extends System {
	private readonly root = document.createElement('div');
	private pad: DrivePad = null;
	private more: HTMLButtonElement = null;
	private readonly bar = document.createElement('div');
	/** Metres driven since getting in */
	private driven: number = 0;
	private speed: number = 0;
	private isMoreOpen: boolean = false;
	private isOn: boolean = false;

	public postInit(): void {
		if (!isHudHidden) {
			return;
		}

		const screen = Partmoor.createScreen({onChange: () => this.setOn(screen.kind !== 'computer')});
		this.root.className = styles.root;
		document.documentElement.style.setProperty('--near-width', String(NearWidth));

		const controls = this.systemManager.getSystem(ControlsSystem);
		this.more = this.create('more', '更多', {up: () => this.openMore(!this.isMoreOpen)});

		// the pad names its parts after it has wired them: the name is read at the press
		const press: typeof Partmoor.press = (element, on) => Partmoor.press(element, {...on, down: at => {
			if (element.dataset.phone !== 'wheel') {
				pressed('phone-' + element.dataset.phone);
			}

			on.down?.(at);
		}});
		this.pad = new DrivePad({root: this.root, press, speed: () => this.speed, styles: padStyles});
		for (const name of ['wheel', 'gas', 'brake'] as const) {
			this.pad[name].classList.add(styles.spot, styles.pad);
			PhoneHudSystem.place(this.pad[name], name);
		}

		// speed, how far, how the car is: what the game has of it
		this.bar.className = styles.bar;
		this.bar.dataset.phone = 'bar';
		this.root.append(this.bar);

		// nobody hears a finger lifted from a page that is not in front: the car would go on by itself
		const release = (): void => this.pad.release();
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

	private create(name: keyof typeof Icons, label: string, on: {down?: () => void; up?: () => void}, spot?: PhoneButton): HTMLButtonElement {
		const button = document.createElement('button');
		button.innerHTML = Icons[name];
		button.dataset.phone = name;
		button.setAttribute('aria-label', label);
		button.className = spot ? `${styles.button} ${styles.spot}` : `${styles.button} ${styles.corner}`;

		if (spot) {
			PhoneHudSystem.place(button, spot);
		}

		// not `click`: phones send none for a second finger
		Partmoor.press(button, {down: () => {
			// the same action as the key V: the same name
			pressed('phone-' + name);
			on.down?.();
		}, up: () => on.up?.()});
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
		const mode = !isWalking ? 'off' : ride ? ride.seat ? 'seat' : 'drive' : controls.isStickUsed ? 'moving' : 'walk';

		if (this.root.dataset.mode !== mode) {
			this.root.dataset.mode = mode;
		}

		if (!isWalking) {
			this.pad?.release();
		}

		// carried along there is nothing to drive with (#1283)
		if (ride && !ride.seat) {
			this.speed = ride.state.speed;
			const seconds = deltaTime || 0;
			// state.speed is metres per second
			this.driven += Math.abs(this.speed) * seconds;
			controls.setPads(this.pad.step(this.speed, padStyles.pressed));
			this.showBar(!!ride.isStalled);
		} else {
			this.speed = ride?.state.speed ?? 0;
			this.driven = 0;
			this.pad?.release();
			controls.setPads(null);
		}

		if (!isWalking) {
			return;
		}

		const dock = getActionDock();

		// a car has no crouching
		dock.show('C', ride || controls.isSwimming ? null : controls.isCrouchToggled ? '站起來' : '蹲下', () => controls.setCrouchToggled(!controls.isCrouchToggled));

		const isDead = document.documentElement.classList.contains('is-infect');
		const near = ride ? (Math.abs(this.speed) < LeaveSpeed ? 'E' : null) : pickNear(dock.shown, NearKeys);

		// a door and something to search: neither is put away (#815)
		const isSearching = isDead && near === 'E' && dock.shown.includes('J');

		let hasMore = false;

		for (const key of dock.shown) {
			const own = (ride && key === 'X' ? null : getOwnPlace(key, isDead, isSearching)) ?? (isSearching && key === 'J' ? 'search' : null);
			const place = own ?? (ride?.seat && key === 'V' ? 'near' : key === near ? (ride ? 'leave' : 'near') : ride && key === 'E' ? 'none' : 'more');
			hasMore ||= place === 'more';
			dock.place(key, place,
				button => PhoneHudSystem.place(button, own ?? (ride && place !== 'near' ? 'leave' : 'near')));
		}

		if (this.more.hidden === hasMore) {
			this.more.hidden = !hasMore;
			this.openMore(false);
		}
	}

	private showBar(isStalled: boolean): void {
		const far = this.driven < 1000 ? `${Math.round(this.driven)} m` : `${(this.driven / 1000).toFixed(1)} km`;
		const html = `<b>${Math.round(Math.abs(this.speed) * 3.6)}</b><small>km/h</small><span>${far}</span>` +
			(isStalled ? '<em>泡水熄火</em>' : '');

		if (this.bar.innerHTML !== html) {
			this.bar.innerHTML = html;
		}
	}
}
