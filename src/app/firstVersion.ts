// The first version (#380, owner 2026-12-27): only the settings gear on the screen, no flying, no hunger.
// Everything is only put away: turn a switch to false and it is back.
import {isDebugMode} from "./debug";

export const FirstVersion = {
	/** Panels and buttons that stay on the screen are hidden */
	hideHud: true,
	/** The live site is walked, not flown */
	noFlight: true,
	/** Food does not run down and nobody starves */
	noHunger: true,
	/** The news cards of the story (快訊、即時、社會、警報) belong to the story mode, which is not there yet (#532) */
	noNews: true
};

/** ?debug and ?fly are for making the game and its pictures: they keep flying and the panels */
const isTool = isDebugMode || typeof location !== 'undefined' && new URLSearchParams(location.search).has('fly');

export const isHudHidden: boolean = FirstVersion.hideHud && !isTool;
export const canFly: boolean = !FirstVersion.noFlight || isTool;

// on <html>: the theme writes over the classes of <body>
if (isHudHidden && typeof document !== 'undefined') {
	document.documentElement.classList.add('minimal-hud');
}
