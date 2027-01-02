// How much help in the bends the player wants (#1408), kept in this browser; none kept: what config.json gives this way of playing
import Menu from "~/app/menu/menuState";
import {getUsualLevel, HelpLevel, readLevel} from "~/lib/game/rideHelp";

const Key = 'tiecuo-ride-help';
const touch = typeof window === 'undefined' ? null : window.matchMedia?.('(pointer: coarse)');
let kept: HelpLevel | null | undefined;

/** The player's own choice, null without one */
export function getRideHelpChoice(): HelpLevel | null {
	if (kept === undefined) {
		try {
			kept = readLevel(localStorage.getItem(Key));
		} catch (e) {
			kept = null;
		}
	}

	return kept;
}

/** Null: as the way of playing has it again */
export function setRideHelpChoice(level: HelpLevel | null): void {
	kept = level;

	try {
		if (level) {
			localStorage.setItem(Key, level);
		} else {
			localStorage.removeItem(Key);
		}
	} catch (e) {
		// not allowed: it holds until the page is closed
	}
}

/** The one that is on now */
export const getRideHelpLevel = (): HelpLevel =>
	getRideHelpChoice() ?? getUsualLevel(Menu.mode, Boolean(touch?.matches));
