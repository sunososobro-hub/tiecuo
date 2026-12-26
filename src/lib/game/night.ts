// Night (#4): from the first day on, each day starts in the dark. A lit window then brings the dead. 估.

/** How much of each day is dark */
export const NightShare = 0.3;

/** @param time seconds into the story; the first day has no night, the dead are not there yet */
export const isNight = (time: number, day: number): boolean => time >= day && time % day < NightShare * day;
