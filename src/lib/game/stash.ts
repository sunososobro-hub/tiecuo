// What the player has put away at home (#64). Pure numbers; home is wherever they first set out from.

import {BagSize} from "./foraging";
import {isDead, Survivor} from "./hunger";

/** This close counts as being home, metres. 估 */
export const HomeRange = 8;

export interface Stash {
	meals: number;
}

export function createStash(): Stash {
	return {meals: 0};
}

/** What the one button at home does: put down everything carried, or with empty hands take back what the bag holds */
export function moveAtHome(stash: Stash, survivor: Survivor): 'store' | 'take' | null {
	if (isDead(survivor)) {
		return null;
	}

	if (survivor.meals > 0) {
		return 'store';
	}

	return stash.meals > 0 ? 'take' : null;
}

export function useHome(stash: Stash, survivor: Survivor): void {
	const move = moveAtHome(stash, survivor);

	if (move === 'store') {
		stash.meals += survivor.meals;
		survivor.meals = 0;
	} else if (move === 'take') {
		survivor.meals = Math.min(BagSize, stash.meals);
		stash.meals -= survivor.meals;
	}
}

export function describeFirstDay(stash: Stash, survivor: Survivor): string {
	return `家裡存了 ${stash.meals} 份乾糧，身上還有 ${survivor.meals} 份。`;
}
