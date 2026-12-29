// How a new game on the map opens (#431): a month into the outbreak. The numbers are Tuning.start.

import type {Arms} from "./arms";
import {MaxRounds, Rounds} from "./guns";
import {Tuning} from "./tuning";

/** What the phone says, in place of the ordinary day of /street/ */
export const MonthEvents = [
	{at: 8, news: ['警報', '爆發滿一個月。請留在室內，鎖好門窗，不要靠近被咬的人。']},
	{at: 60, news: ['廣播', '車站、醫院和市場一帶感染者很多，能繞就繞。']}
];

/** In a new player's hands */
export function armNewcomer(arms: Arms, rounds: Rounds): void {
	const {billhook, pistol, rounds: count} = Tuning.start;

	if (billhook) {
		arms.billhook = 1;
	}

	if (pistol) {
		arms.worn_pistol = 1;
		rounds.worn_pistol = Math.min(count, MaxRounds.worn_pistol);
	}
}
