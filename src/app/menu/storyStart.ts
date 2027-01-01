// Where the survival story begins (#1148): at the door of the home of outbreak.json for somebody new, else where one left it
import MathUtils from "../../lib/math/MathUtils";
import {readGame, SaveKey, writeGame} from "../../lib/game/save";
import {getDoorstep} from "../../lib/game/story/house";
import {moveHome} from "../../lib/game/story/moved";
import {getSurvival} from "../../lib/game/story/survival";
import {defaultPlayer} from "../../lib/game/who";
import {getGameStorage} from "../debug";
import type {Start} from "./menuState";

/** Where the kept game was left, or null */
function getKept(): {lat: number; lon: number} | null {
	try {
		const kept = readGame(getGameStorage().getItem(SaveKey));
		const moved = moveHome(kept, getSurvival().outbreak);
		const game = moved ?? kept;

		// written back: everybody else who reads it finds it moved already
		if (moved) {
			getGameStorage().setItem(SaveKey, writeGame(moved));
		}

		const {x, z} = game.at ?? game.home;

		return MathUtils.meters2degrees(x, z);
	} catch (e) {
		return null;
	}
}

export function getStoryWaiting(): {lat: number; lon: number} {
	const {lat, lon} = getDoorstep(getSurvival().outbreak.home);

	return getKept() ?? {lat, lon};
}

export function createStoryStart(): Start {
	if (getKept()) {
		return {};
	}

	// the clothes of every day: no helmet and no raincoat
	const {gear, ...who} = defaultPlayer();

	return {who, place: getDoorstep(getSurvival().outbreak.home)};
}
