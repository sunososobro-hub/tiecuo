// Night (#4, #534): from 18:30 to 05:30 on the clock of street/story.js. The dead see less, a lit window brings them. 估.
import {Tuning} from "./tuning";


/** @param time seconds into the story */
export const isNight = (time: number, day: number): boolean => {
	const f = time % day / day;

	return f >= Tuning.game.duskShare && f < Tuning.game.duskShare + Tuning.game.darkShare;
};
