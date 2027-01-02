// What the player has put away at home (#64). Pure numbers; home is wherever they first set out from.

import {BagSize} from "./foraging";
import {Health, MaxMedicine} from "./health";
import {bagLoad, isDead, Survivor} from "./hunger";

/** This close counts as being home, metres. 估 */
export const HomeRange = 8;

export interface Stash {
	meals: number;
	water: number;
	medicine: number;
}

export function createStash(): Stash {
	return {meals: 0, water: 0, medicine: 0};
}

/** What the one button at home does: put down everything carried, or with an empty bag take back what it holds */
export function moveAtHome(stash: Stash, survivor: Survivor, health: Health): 'store' | 'take' | null {
	if (isDead(survivor)) {
		return null;
	}

	if (bagLoad(survivor, health.medicine) > 0) {
		return 'store';
	}

	return bagLoad(stash, stash.medicine) > 0 ? 'take' : null;
}

export function useHome(stash: Stash, survivor: Survivor, health: Health): void {
	const move = moveAtHome(stash, survivor, health);

	if (move === 'store') {
		stash.meals += survivor.meals;
		stash.water += survivor.water;
		stash.medicine += health.medicine;
		survivor.meals = survivor.water = health.medicine = 0;
		return;
	}

	if (move === 'take') {
		fillBag(stash, survivor, health);
	}
}

/** Out of what is put away into the bag, as much as it holds */
export function fillBag(stash: Stash, survivor: Survivor, health: Health): void {
	// one of each in turn, so that much of one thing does not crowd the others out of the bag
	for (let moved = true; moved;) {
		moved = false;

		for (const kind of ['meals', 'water', 'medicine'] as const) {
			if (stash[kind] < 1 || bagLoad(survivor, health.medicine) >= BagSize ||
				(kind === 'medicine' && health.medicine >= MaxMedicine)) {
				continue;
			}

			stash[kind]--;
			moved = true;

			if (kind === 'medicine') {
				health.medicine++;
			} else {
				survivor[kind]++;
			}
		}
	}
}

/** The end of the first day: what is at home, what is still carried, what money was never spent */
export function describeFirstDay(stash: Stash, survivor: Survivor, health: Health): string {
	const list = (meals: number, water: number, medicine: number): string => `乾糧 ${meals}、水 ${water}、藥 ${medicine}`;

	return `家裡存了${list(stash.meals, stash.water, stash.medicine)}。` +
		`身上還有${list(survivor.meals, survivor.water, health.medicine)}，沒花完的錢 $${survivor.money}。`;
}
