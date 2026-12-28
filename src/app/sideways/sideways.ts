import {goSideways} from "~/lib/game/sideways";
import {IsPhone, isTurned} from "./turn";
import styles from './sideways.scss';

/** As long as the picture of the phone turns, and a little to see it stand (sideways.scss), ms */
const HintTime = 1900;

/** Phones play sideways (#574, #607): into the full screen where that works, else the picture is turned (turn.ts) */
class Sideways {
	public readonly isPhone: boolean = IsPhone;

	public constructor() {
		if (isTurned()) {
			Sideways.showHint();
		}
	}

	/** During the tap that starts the game. Tablets and computers are left as they are */
	public start(): void {
		if (this.isPhone) {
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
