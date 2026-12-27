import '../../../../partmoor/buttons.js';
import '../../../../partmoor/screen.js';
import styles from './Hud.scss';

/** From the nearest to the thumb upwards: what is urgent or used most comes first, and a button keeps its place among the others */
const Order = ['R', 'K', 'E', 'Q', 'J', 'G', 'U', 'T', 'Y', 'B', 'X', 'O', 'H', 'Z', 'I', 'L', 'N'];

interface Action {
	button: HTMLButtonElement;
	label: Text;
	run: () => void;
	isShown: boolean;
	/** The key works without the button */
	isKeyFree: boolean;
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
				action.run();
			}
		});
	}

	private create(key: string): Action {
		const button = document.createElement('button');
		const hint = document.createElement('kbd');
		const action: Action = {button, label: document.createTextNode(''), run: null, isShown: false, isKeyFree: false};

		button.className = styles.action;
		button.dataset.action = key;
		button.hidden = true;
		button.style.order = String(Order.indexOf(key));
		hint.textContent = key;
		button.append(action.label, hint);

		// not `click`: phones send none for a second finger while the first one holds the stick
		Partmoor.press(button, {
			up: ({x, y, cancelled}) => {
				const box = button.getBoundingClientRect();

				if (!cancelled && !button.hidden && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
					action.run();
				}
			}
		});
		// Enter on a button, or a screen reader
		button.addEventListener('click', e => {
			if (e.detail === 0) {
				action.run();
			}
		});

		this.element.append(button);
		this.actions.set(key, action);

		return action;
	}

	/** Null takes the button away. Asked every frame, so only a change touches the page */
	public show(key: string, label: string | null, run: () => void, isKeyFree: boolean = false): void {
		if (label === null && !isKeyFree && !this.actions.has(key)) {
			return;
		}

		const action = this.actions.get(key) ?? this.create(key);

		action.run = run;
		action.isKeyFree = isKeyFree;

		if (action.isShown !== (label !== null)) {
			action.isShown = label !== null;
			action.button.hidden = !action.isShown;
		}

		if (label !== null && action.label.data !== label) {
			action.label.data = label;
		}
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
