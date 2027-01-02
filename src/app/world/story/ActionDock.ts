import '../../../../partmoor/buttons.js';
import '../../../../partmoor/screen.js';
import styles from './Hud.scss';
import {pressed} from '~/app/playStats';

/** From the nearest to the thumb upwards: what is urgent or used most comes first, and a button keeps its place among the others */
const Order = ['fire', 'Rise', 'Dive', 'Space', 'K', 'R', 'E', 'V', 'J', 'G', 'U', 'T', 'P', 'Y', 'B', 'X', 'O', 'H', 'Z', 'I', 'L', 'N', 'Q'];

/** The name a button of the dock is counted under; C is the crouching that other buttons and the key do too */
const statOf = (key: string): string => key === 'C' ? 'crouch' : 'act-' + key;

/** Buttons whose name is no key: what is written on them. Their keys are heard elsewhere (controls/snorkel.ts) */
const Hints: Record<string, string> = {fire: '左鍵', Rise: 'E', Dive: 'Space'};

interface Action {
	button: HTMLButtonElement;
	label: Text;
	run: () => void;
	isShown: boolean;
	/** The key works without the button */
	isKeyFree: boolean;
	/** For a button that is held: told when it goes down and up, instead of `run` */
	hold: Hold | null;
}

export interface Hold {
	press(isDown: boolean): void;
	/** The key does something else than the button */
	key?(isDown: boolean): void;
	/** The finger slid on while it was held, pixels */
	drag?(dx: number, dy: number): void;
}

/** Everything the walking person can do right now, as one column of buttons at the lower right, each with its key (#271) */
export class ActionDock {
	private readonly element = document.createElement('div');
	private readonly actions = new Map<string, Action>();

	public constructor() {
		this.element.className = styles.dock;
		document.body.appendChild(this.element);
		// above the credits at the bottom edge
		Partmoor.placeAction(this.element, {right: 12, bottom: 56});
		Partmoor.guardTouch([this.element], {during: 'walking'});

		// the names of keys mean nothing to a finger
		const showKeys = (kind: string): void => {
			this.element.classList.toggle(styles['dock--keys'], kind === 'computer');
			this.element.dataset.dock = kind;
		};
		showKeys(Partmoor.createScreen({onChange: ({kind}) => showKeys(kind)}).kind);

		window.addEventListener('keydown', e => {
			if (e.repeat || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) {
				return;
			}

			const action = this.actions.get(e.code.replace(/^Key/, ''));

			if (action && (action.isShown || action.isKeyFree)) {
				pressed(statOf(action.button.dataset.action));
				if (action.hold) {
					(action.hold.key ?? action.hold.press)(true);
				} else {
					action.run();
				}
			}
		});
		window.addEventListener('keyup', e => {
			const hold = this.actions.get(e.code.replace(/^Key/, ''))?.hold;
			(hold?.key ?? hold?.press)?.(false);
		});
	}

	private create(key: string): Action {
		const button = document.createElement('button');
		const hint = document.createElement('kbd');
		const action: Action = {button, label: document.createTextNode(''), run: null, isShown: false, isKeyFree: false, hold: null};

		button.className = styles.action;
		button.dataset.action = key;
		button.hidden = true;
		button.style.order = String(Order.indexOf(key));
		// `fire` is the left button of the mouse: no key of the keyboard
		hint.textContent = Hints[key] ?? key;
		button.append(action.label, hint);

		// not `click`: phones send none for a second finger while the first one holds the stick
		Partmoor.press(button, {
			down: () => {
				pressed(statOf(key));
				action.hold?.press(true);
			},
			move: (dx, dy) => action.hold?.drag?.(dx, dy),
			up: ({x, y, cancelled}) => {
				if (action.hold) {
					action.hold.press(false);
					return;
				}

				const box = button.getBoundingClientRect();

				if (!cancelled && !button.hidden && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
					action.run();
				}
			}
		});
		// Enter on a button, or a screen reader
		button.addEventListener('click', e => {
			if (e.detail === 0) {
				pressed(statOf(key));
				action.hold?.press(true);
				action.hold?.press(false);
				action.run();
			}
		});

		this.element.append(button);
		this.actions.set(key, action);

		return action;
	}

	/** Null takes the button away. Asked every frame, so only a change touches the page */
	public show(key: string, label: string | null, run: () => void, isKeyFree: boolean = false, hold: Hold = null): void {
		if (label === null && !isKeyFree && !this.actions.has(key)) {
			return;
		}

		const action = this.actions.get(key) ?? this.create(key);

		action.run = run;
		action.isKeyFree = isKeyFree;
		action.hold = hold ?? action.hold;

		if (action.isShown !== (label !== null)) {
			action.isShown = label !== null;
			action.button.hidden = !action.isShown;

			// a button that goes away lets go
			if (!action.isShown) {
				action.hold?.press(false);
				action.hold?.key?.(false);
			}
		}

		if (label !== null && action.label.data !== label) {
			action.label.data = label;
		}
	}

	/** Dimmed while it cannot be used yet (#908) */
	public rest(key: string, isResting: boolean): void {
		const button = this.actions.get(key)?.button;

		if (button && (button.dataset.resting === 'true') !== isResting) {
			button.dataset.resting = String(isResting);
		}
	}

	/** What is written on a button, null while it is away */
	public getLabel(key: string): string | null {
		const action = this.actions.get(key);

		return action?.isShown ? action.label.data : null;
	}

	/** The keys of the buttons that are there now */
	public get shown(): string[] {
		return [...this.actions].filter(([, action]) => action.isShown).map(([key]) => key);
	}

	/** On a phone every button has its own place (PhoneHud.scss); `set` is only asked when that changes */
	public place(key: string, place: 'fire' | 'leap' | 'tongue' | 'push' | 'eye' | 'ear' | 'jump' | 'rise' | 'dive' | 'near' | 'leave' | 'search' | 'more' | 'none', set: (button: HTMLElement) => void): void {
		const {button} = this.actions.get(key);

		if (button.dataset.place !== place) {
			button.dataset.place = place;
			set(button);
		}
	}

	public setMoreOpen(isOpen: boolean): void {
		this.element.dataset.open = String(isOpen);
	}

	public hide(key: string): void {
		this.show(key, null, () => {});
	}
}

let dock: ActionDock = null;

/** Doors and the survival game share one */
export default function getActionDock(): ActionDock {
	return dock ??= new ActionDock();
}
