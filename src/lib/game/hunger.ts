// The player's hunger and how many days they have lived (#4). Pure numbers: no drawing, no clock of its own.
// Every number here is 估, a guess to be tuned by playing.
import {Tuning} from "./tuning";


export interface Survivor {
	/** 1 full, 0 starved to death */
	food: number;
	meals: number;
	water: number;
	/** 只有第一天花得掉 */
	money: number;
	/** Seconds lived */
	lived: number;
	/** How it ended, when it was not hunger */
	cause?: 'turned' | 'fever' | 'bitten' | 'crashed' | 'thirst';
}


/** How many places of the bag are used: food, water and medicine share it */
export const bagLoad = ({meals, water}: {meals: number; water: number}, medicine: number): number => meals + water + medicine;

export function createSurvivor(): Survivor {
	return {food: 1, meals: Tuning.game.startMeals, water: 0, money: Tuning.game.startMoney, lived: 0};
}

export const isDead = (survivor: Survivor): boolean => survivor.food <= 0;

/**
 * @param day seconds of play in one day
 * @param starves false: only the days go by and one stays full (#380)
 */
export function passTime(survivor: Survivor, seconds: number, day: number, starves: boolean = true): void {
	if (isDead(survivor)) {
		return;
	}

	if (!starves) {
		survivor.lived += seconds;
		survivor.food = 1;
		return;
	}

	const lasting = Math.min(seconds, survivor.food * Tuning.game.daysWithoutFood * day);
	survivor.lived += lasting;
	survivor.food = lasting < seconds ? 0 : survivor.food - seconds / (Tuning.game.daysWithoutFood * day);
}

/** True when a meal was eaten */
export function eat(survivor: Survivor): boolean {
	if (isDead(survivor) || survivor.meals < 1) {
		return false;
	}

	survivor.meals--;
	survivor.food = Math.min(1, survivor.food + Tuning.game.mealValue);

	return true;
}

/** There is a meal, and none of it would be wasted */
export const wantsFood = (survivor: Survivor): boolean =>
	!isDead(survivor) && survivor.meals >= 1 && survivor.food <= 1 - Tuning.game.mealValue;

/** @param today the number of the day where the game has its own (#1148); else it is the days lived, from 1 */
export function describeSurvivor(survivor: Survivor, day: number, today?: number): string {
	const days = today ?? Math.floor(survivor.lived / day) + 1;

	const end = {turned: '你變成殭屍了', fever: '傷口惡化，你沒撐過去', bitten: '你被咬死了', crashed: '你摔車死了', thirst: '你渴死了'}[survivor.cause] ?? '你餓死了';

	return isDead(survivor) ?
		`${end}。活到第 ${days} 天。` :
		`第 ${days} 天　飽足 ${Math.ceil(survivor.food * 100)}%`;
}
