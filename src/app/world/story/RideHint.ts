// 自己寫 彎道輔助按鈕：只有這款遊戲有的一顆開關，位置跟著下車鈕；字在 lib/game/rideHelp.ts
import '../../../../partmoor/buttons.js';
import {getRideHelpLevel, setRideHelpChoice} from "~/app/rideHelpChoice";
import {getButton} from "~/lib/game/rideHelp";
import styles from './RideHint.scss';

/** The key that puts the help off and on again (#1554) */
const Code = 'KeyI';
/** Between it and the words of E, pixels */
const Gap = 8;

/** Beside 下車 while one rides: whether 輕鬆 is on. A press or the key goes between 輕鬆 and 標準, as in the settings (#1554) */
export default class RideHint {
	private readonly box = document.createElement('button');
	private readonly text = document.createTextNode('');
	private readonly state = document.createElement('b');
	private readonly touch = window.matchMedia('(pointer: coarse)');
	private isUp: boolean = false;

	public constructor() {
		this.box.className = styles.hint;
		this.box.dataset.rideHint = '';
		this.box.hidden = true;
		this.box.append(this.text, this.state);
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
		this.box.blur();
	}

	/** Asked every frame. `isUp`: one rides something that has the help, and nothing covers the game */
	public show(isUp: boolean): void {
		this.isUp = isUp;

		if (this.box.hidden === isUp) {
			this.box.hidden = !isUp;
		}

		if (!isUp) {
			return;
		}

		const view = getButton(getRideHelpLevel(), this.touch.matches ? '' : Code.slice(3));

		if (this.text.data !== view.text) {
			this.text.data = view.text;
		}

		if (this.state.textContent !== view.state) {
			this.state.textContent = view.state;
		}

		if (this.box.getAttribute('aria-pressed') !== String(view.isOn)) {
			this.box.setAttribute('aria-pressed', String(view.isOn));
		}

		this.follow();
	}

	/** With a keyboard E says 下車 in the lower left corner, and this stands right of it. A phone has its place in the styles */
	private follow(): void {
		const prompt = document.documentElement.classList.contains('phone-hud') ? null :
			document.querySelector<HTMLElement>('.interact-prompt');
		const left = prompt?.offsetWidth ? `${prompt.offsetLeft + prompt.offsetWidth + Gap}px` : '';

		if (this.box.style.left !== left) {
			this.box.style.left = left;
		}
	}
}
