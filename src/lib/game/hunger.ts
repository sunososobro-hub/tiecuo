// The player's hunger and how many days they have lived (#4). Pure numbers: no drawing, no clock of its own.
// Every number here is 估, a guess to be tuned by playing.

/** 吃飽撐幾個遊戲天 */
export const DaysWithoutFood = 1.5;
/** 一餐補回多少（1 是全飽） */
export const MealValue = 0.6;
/** 出門時身上帶的 */
export const StartMeals = 2;

export interface Survivor {
	/** 1 full, 0 starved to death */
	food: number;
	meals: number;
	/** 身上的錢，元；沒寫就是還沒花過（foraging.ts） */
	money?: number;
	/** Seconds lived */
	lived: number;
	/** How it ended, when it was not hunger */
	cause?: 'turned' | 'fever';
}

export function createSurvivor(): Survivor {
	return {food: 1, meals: StartMeals, lived: 0};
}

export const isDead = (survivor: Survivor): boolean => survivor.food <= 0;

/** @param day seconds of play in one day */
export function passTime(survivor: Survivor, seconds: number, day: number): void {
	if (isDead(survivor)) {
		return;
	}

	const lasting = Math.min(seconds, survivor.food * DaysWithoutFood * day);
	survivor.lived += lasting;
	survivor.food = lasting < seconds ? 0 : survivor.food - seconds / (DaysWithoutFood * day);
}

/** True when a meal was eaten */
export function eat(survivor: Survivor): boolean {
	if (isDead(survivor) || survivor.meals < 1) {
		return false;
	}

	survivor.meals--;
	survivor.food = Math.min(1, survivor.food + MealValue);

	return true;
}

export function describeSurvivor(survivor: Survivor, day: number): string {
	const days = Math.floor(survivor.lived / day) + 1;

	const end = {turned: '你變成殭屍了', fever: '傷口惡化，你沒撐過去'}[survivor.cause] ?? '你餓死了';

	return isDead(survivor) ?
		`${end}。活到第 ${days} 天。` :
		`第 ${days} 天　飽足 ${Math.ceil(survivor.food * 100)}%　乾糧 ${survivor.meals}`;
}
