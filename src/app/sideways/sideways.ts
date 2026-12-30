import {
	canFullscreen, goSideways, isFullscreenMissing, isTapToEnter, leaveFullscreen
} from "~/lib/game/sideways";
import {IsPhone, isTurned, keepUpright} from "./turn";
import styles from './sideways.scss';

/** As long as the picture of the phone turns, and a little to see it stand (sideways.scss), ms */
const HintTime = 1900;

/** Phones play sideways (#574, #607): into the full screen where that works, else the picture is turned (turn.ts) */
class Sideways {
	public readonly isPhone: boolean = IsPhone;

	/** The player left the full screen by its button: not pulled back before the page is loaded anew */
	private hasLeft: boolean = false;
	/** A page that may be seen upright is up (#973): a tap on it does not lock the phone sideways */
	private isUpright: boolean = false;

	public constructor() {
		if (isTurned()) {
			Sideways.showHint();
		}

		// pointerup: the browser counts a finger as a tap when it is lifted, not when it lands
		window.addEventListener('pointerup', e => {
			const isLink = Boolean((e.target as Element).closest?.('a'));

			if (!this.isUpright && isTapToEnter(document, {
				isPhone: this.isPhone, isInstalled: this.isInstalled(), hasLeft: this.hasLeft, isLink
			})) {
				this.start();
			}
		}, true);
	}

	/**
	 * Says whether the page that is up is shown upright (#973). Before it the hint to turn the phone is taken away, after
	 * it, when the picture turns, it is said again. A button that starts playing still calls `start` during its tap
	 */
	public holdUpright(value: boolean): void {
		if (value === this.isUpright) {
			return;
		}

		this.isUpright = value;

		if (value && this.isPhone) {
			document.querySelector('[data-turn]')?.remove();

			// locked by the game before: given back, or the phone stays sideways
			try {
				window.screen.orientation?.unlock?.();
			} catch (e) {
				// no lock here
			}
		}

		keepUpright(value);

		if (!value && isTurned()) {
			Sideways.showHint();
		}
	}

	/** Opened from the phone's home screen it has no address bar to begin with. In the full screen this is true too */
	public isInstalled(): boolean {
		return window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
	}

	/** Whether the button into the full screen is shown */
	public isMissing(): boolean {
		return isFullscreenMissing(document, this.isPhone, this.isInstalled());
	}

	/** A phone whose browser has no full screen for pages (Safari on an iPhone), and still shows its bar */
	public isRefused(): boolean {
		return this.isPhone && !canFullscreen(document) && !this.isInstalled();
	}

	/** By a button that says full screen */
	public enter(): void {
		this.hasLeft = false;
		this.start();
	}

	public leave(): void {
		this.hasLeft = true;
		leaveFullscreen(document);
	}

	/** During the tap that starts the game. Tablets and computers are left as they are */
	public start(): void {
		if (this.isPhone && !this.hasLeft) {
			goSideways(document, window.screen as Parameters<typeof goSideways>[1]);
		}
	}

	/** Said once, in nobody's way: lay the phone on its side. It stands upright in the page, as the phone still does */
	private static showHint(): void {
		const hint = document.createElement('div');
		const phone = document.createElement('div');

		hint.className = styles.hint;
		hint.dataset.turn = '';
		phone.className = styles.phone;
		hint.append(phone, '把手機打橫');
		document.body.append(hint);
		setTimeout(() => hint.remove(), HintTime);
	}
}

export default new Sideways();
