import {pressed} from "~/app/playStats";
import {getHudTools, HudTool} from "~/lib/game/hudTools";

/** The report's button listens for this: it stays where it was, to say how the sending went */
export const ShotEvent = 'tiecuo-shot';

/**
 * The tools that had buttons of their own on the screen (#903), as items of the gear's menu (partmoor `menu`), each under
 * its name. Asked for every time the menu is drawn, so that the words of the sound button follow the sound
 */
export function getToolItems(toggleView: () => void): Partial<Record<HudTool, PartmoorMenuItem>> {
	// WalkSounds' button: not drawn, but it is the one that knows
	const sound = document.querySelector<HTMLButtonElement>('.walk-mute:not([hidden])');
	const run: Record<HudTool, () => void> = {
		// counted by hand (#909); the sound button counts itself when clicked
		view: () => {
			pressed('view');
			toggleView();
		},
		sound: () => sound?.click(),
		shot: () => {
			pressed('shot-report');
			window.dispatchEvent(new Event(ShotEvent));
		}
	};

	// M is the island map of the dead (#1260)
	const soundKey = document.documentElement.classList.contains('is-infect') ? undefined : 'M';

	return Object.fromEntries(getHudTools(
		document.body.classList.contains('walking'), sound ? sound.getAttribute('aria-pressed') === 'true' : null
	).map(({key, label}) => [key, {
		label,
		key: key === 'view' ? 'V' : key === 'sound' ? soundKey : undefined,
		// the sound is turned over with the menu still there, to be seen to have happened
		keep: key === 'sound',
		data: {'hud-tool': key},
		onClick: run[key]
	}]));
}
