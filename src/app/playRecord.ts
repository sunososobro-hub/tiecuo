import SystemManager from "./SystemManager";
import ControlsSystem from "./systems/ControlsSystem";
import Menu from "./menu/menuState";
import startRecord from "./startRecord";
import lossRecord from "./lossRecord";
import {frame, setMode, step} from "./playStats";
import session from "./duel/session";

/**
 * Once in every frame of the game: how far this start has got, for the next one, and what the counts are told
 * @param seconds the real time since the last frame
 * @param deltaTime the same in the game, which a crash slows
 */
export function recordPlay(systemManager: SystemManager, seconds: number, deltaTime: number, isPaused: boolean): void {
	startRecord.reach('遊戲中');
	startRecord.play(deltaTime);

	if (systemManager.getSystem(ControlsSystem)?.walkState === 'walking' && !Menu.isEntering) {
		if (Menu.mode === 'infect' || Menu.mode === 'zombie') {
			setMode(session.round ? 'duel' : Menu.mode === 'infect' ? 'infect' : 'survival');
		}

		step('in');

		// the real time between two frames, not the slowed one of a crash
		if (!isPaused) {
			frame(seconds);
		}
	}

	lossRecord.play(startRecord.seconds);
}
