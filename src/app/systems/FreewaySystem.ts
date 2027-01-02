// Starts 「國道」 (#1566) and does nothing in any other way of playing. What is played is world/freeway/FreewayPlay.ts, a download of its own

import System from "../System";
import ControlsSystem from "./ControlsSystem";
import Menu from "../menu/menuState";
import type FreewayPlay from "../world/freeway/FreewayPlay";

/** Seconds until it is asked for again when it did not come */
const AgainAfter = 5;

export default class FreewaySystem extends System {
	private play: FreewayPlay = null;
	private isLoading: boolean = false;
	private pause: number = 0;

	public postInit(): void {
	}

	public update(deltaTime: number): void {
		// not over the home page
		this.play?.setShown(!Menu.open);

		if (Menu.mode !== 'freeway' || Menu.open) {
			return;
		}

		if (this.play) {
			this.play.update();
			return;
		}

		this.pause -= deltaTime || 0;

		// made with the camera, in the first update of the controls
		if (this.isLoading || this.pause > 0 || this.systemManager.getSystem(ControlsSystem).walkState === 'off') {
			return;
		}

		this.isLoading = true;
		// partmoor's `route` hangs itself on `Partmoor`
		Promise.all([import('../world/freeway/FreewayPlay'), import('../../../partmoor/route/route.js')]).then(([{default: Play}]) => {
			this.play = new Play(this.systemManager);
		}).catch(e => {
			console.warn('國道 did not load', e);
			this.pause = AgainAfter;
		}).then(() => {
			this.isLoading = false;
		});
	}
}
