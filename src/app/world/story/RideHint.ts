// 自己寫 彎道輔助提示：只有這款遊戲有的一行字；何時出現、寫什麼在 lib/game/rideHelp.ts
import '../../../../partmoor/buttons.js';
import {getRideHelpLevel, setRideHelpChoice} from "~/app/rideHelpChoice";
import {getHint} from "~/lib/game/rideHelp";
import styles from './RideHint.scss';

/** The key that puts the help off and on again (#1554) */
const Code = 'KeyI';

/** 輕鬆 slows down by itself: this says so, and how to stop it (#1554). A press or the key goes between 輕鬆 and 標準, as in the settings */
export default class RideHint {
	private readonly box = document.createElement('button');
	private readonly text = document.createElement('b');
	private readonly how = document.createElement('small');
	private readonly touch = window.matchMedia('(pointer: coarse)');
	private isUp: boolean = false;
	private isChanged: boolean = false;
	private since: number = 0;

	public constructor() {
		this.box.className = styles.hint;
		this.box.dataset.rideHint = '';
		this.box.hidden = true;
		this.box.append(this.text, this.how);
		document.body.append(this.box);

		// not `click`: phones send none for a second finger while the first one drives
		Partmoor.press(this.box, {up: ({cancelled}) => {
			if (!cancelled) {
				this.toggle();
			}
		}});
		// Enter on the button, or a screen reader
		this.box.addEventListener('click', e => {
			if (e.detail === 0) {
				this.toggle();
			}
		});
		Partmoor.guardTouch([this.box], {during: 'walking'});

		window.addEventListener('keydown', e => {
			if (e.code === Code && this.isUp && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey &&
				!(e.target instanceof HTMLInputElement) && !document.documentElement.classList.contains('photo-on')) {
				this.toggle();
			}
		});
	}

	private toggle(): void {
		setRideHelpChoice(getRideHelpLevel() === 'easy' ? 'standard' : 'easy');
		this.isChanged = true;
		this.since = 0;
		this.box.blur();
	}

	/** Asked every frame. `isUp`: one rides something that has the help, and nothing covers the game */
	public show(isUp: boolean, seconds: number): void {
		this.isUp = isUp;

		const view = isUp ? getHint(getRideHelpLevel(), this.isChanged, this.since, this.touch.matches, Code.slice(3)) : null;

		if (isUp) {
			this.since += seconds;
		}

		if (this.box.hidden !== (view === null)) {
			this.box.hidden = view === null;
		}

		if (view && this.text.textContent !== view.text) {
			this.text.textContent = view.text;
		}

		if (view && this.how.textContent !== view.how) {
			this.how.textContent = view.how;
		}
	}

	/** Got off: the next ride starts over */
	public rest(): void {
		this.isChanged = false;
		this.since = 0;
		this.show(false, 0);
	}
}
