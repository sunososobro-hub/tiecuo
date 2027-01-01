// Starts 「猜地點」 (#1100) and does nothing in any other way of playing. What is played is world/guess/GuessPlay.ts,
// which is a download of its own: whoever never plays it never loads it.

import System from "../System";
import ControlsSystem from "./ControlsSystem";
import Menu from "../menu/menuState";
import loadGuess from "../world/guess/loadGuess";
import type GuessPlay from "../world/guess/GuessPlay";

/** Seconds until it is asked for again when it did not come */
const AgainAfter = 5;

export default class GuessSystem extends System {
	private play: GuessPlay = null;
	private isLoading: boolean = false;
	private pause: number = 0;

	public postInit(): void {
		// no key of the game does anything, but for the walking ones while one may walk
		window.addEventListener('keydown', e => {
			if (Menu.mode === 'guess' && !Menu.open && !(this.play?.isWalking && /^(Key[WASD]|Arrow|Shift)/.test(e.code))) {
				e.stopImmediatePropagation();
			}
		}, true);
	}

	public update(deltaTime: number): void {
		if (Menu.mode !== 'guess' || Menu.open) {
			return;
		}

		if (this.play) {
			this.play.update(deltaTime);
			return;
		}

		this.pause -= deltaTime || 0;

		// once one stands on the map, whatever is asked of it after that is done
		if (this.isLoading || this.pause > 0 || this.systemManager.getSystem(ControlsSystem).walkState === 'off') {
			return;
		}

		this.isLoading = true;
		loadGuess().then(({default: Play}) => {
			this.play = new Play(this.systemManager);
		}).catch(e => {
			console.warn('猜地點 did not load', e);
			this.pause = AgainAfter;
		}).then(() => {
			this.isLoading = false;
		});
	}
}
