// Starts 「跑山計分」 (#1442) and does nothing in any other way of playing. What is played is world/run/RunPlay.ts, a download of its own

import System from "../System";
import ControlsSystem from "./ControlsSystem";
import Menu from "../menu/menuState";
import type RunPlay from "../world/run/RunPlay";

/** Seconds until it is asked for again when it did not come */
const AgainAfter = 5;

export default class RunSystem extends System {
	private play: RunPlay = null;
	private isLoading: boolean = false;
	private pause: number = 0;

	public postInit(): void {
	}

	public update(deltaTime: number): void {
		if (Menu.mode !== 'race' || Menu.open) {
			return;
		}

		if (this.play) {
			this.play.update(deltaTime);
			return;
		}

		this.pause -= deltaTime || 0;

		// made with the camera, in the first update of the controls
		if (this.isLoading || this.pause > 0 || this.systemManager.getSystem(ControlsSystem).walkState === 'off') {
			return;
		}

		this.isLoading = true;
		// partmoor's parts hang themselves on `Partmoor`
		Promise.all([import('../world/run/RunPlay'), import('../../../partmoor/route/route.js'), import('../../../partmoor/course/course.js')]).then(([{default: Play}]) => {
			this.play = new Play(this.systemManager);
		}).catch(e => {
			console.warn('跑山計分 did not load', e);
			this.pause = AgainAfter;
		}).then(() => {
			this.isLoading = false;
		});
	}
}
