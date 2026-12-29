// The player's own numbers for the help of the others (#878), kept in this browser; none kept: those of config.json
import {Help, HelpLimits, isUsualHelp, readHelp, usualHelp} from "~/lib/game/help";

const Key = 'tiecuo-help';
let kept: string = null;
let isRead = false;

export function getHelp(): Help {
	if (!isRead) {
		isRead = true;

		try {
			kept = localStorage.getItem(Key);
		} catch (e) {
			// not allowed: the usual
		}
	}

	return readHelp(kept);
}

/** Without one, the usual again */
export function setHelp(part: Partial<Help> | null): void {
	const help = part && {...getHelp(), ...part};
	kept = help && !isUsualHelp(help) ? JSON.stringify(help) : null;
	isRead = true;

	try {
		if (kept) {
			localStorage.setItem(Key, kept);
		} else {
			localStorage.removeItem(Key);
		}
	} catch (e) {
		// not allowed: it holds until the page is closed
	}
}

export {HelpLimits, usualHelp};
