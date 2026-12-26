// What the player has put away at home (#64). Pure numbers; home is wherever they first set out from.

import {BagSize} from "./foraging";
import {bagLoad, isDead, Survivor} from "./hunger";

/** This close counts as being home, metres. 估 */
export const HomeRange = 8;

export interface Stash {
	meals: number;
	water: number;
	medicine: number;
}

const Stored: (keyof Stash)[] = ['meals', 'water', 'medicine'];

export function createStash(): Stash {
	return {meals: 0, water: 0, medicine: 0};
}

/** What the one button at home does: put down everything carried, or with an empty bag take back what it holds */
export function moveAtHome(stash: Stash, survivor: Survivor): 'store' | 'take' | null {
	if (isDead(survivor)) {
		return null;
	}

	if (bagLoad(survivor) > 0) {
		return 'store';
	}

	return bagLoad(stash) > 0 ? 'take' : null;
}

/** Taking back fills the bag with meals first, then water, then medicine */
export function useHome(stash: Stash, survivor: Survivor): void {
	const move = moveAtHome(stash, survivor);

	for (const kind of Stored) {
		const amount = move === 'store' ? -survivor[kind] :
			move === 'take' ? Math.min(BagSize - bagLoad(survivor), stash[kind]) : 0;
		survivor[kind] += amount;
		stash[kind] -= amount;
	}
}

/** The end of the first day: what is at home, what is still carried, what money was never spent */
export function describeFirstDay(stash: Stash, survivor: Survivor): string {
	const list = ({meals, water, medicine}: Stash): string => `乾糧 ${meals}、水 ${water}、藥 ${medicine}`;

	return `家裡存了${list(stash)}。身上還有${list(survivor)}，沒花完的錢 $${survivor.money}。`;
}
