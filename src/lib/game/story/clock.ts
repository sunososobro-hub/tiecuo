// The story counts its days from sunrise, the clock of the game from 17:00 (street/story.js). Here one becomes the other,
// so that the hour on the screen, the sky and the day of the story are always the same moment.
import {DAWN, DUSK, minutes, START} from "../../../street/story";
import {StepsPerDay} from "./outbreak";
import {getDay, getDaySeconds, getLightShare, Story} from "./progress";
import type {Scenario} from "./scenario";

/** Shares of a day of the game's clock: 17:00 to dark, and the dark itself */
interface Shares {
	dusk: number;
	dark: number;
}

export function getShares(scenario: Scenario): Shares {
	const light = getLightShare(scenario);

	// the light hours go by evenly from sunrise to dark
	return {dusk: light * (DUSK - START) / (DUSK - DAWN), dark: 1 - light};
}

/** Seconds of the game's clock at which a day of the story comes, and back */
export function dayToTime(scenario: Scenario, day: number): number {
	const {dusk, dark} = getShares(scenario);

	return (day + dusk + dark) * getDaySeconds(scenario);
}

export function timeToDay(scenario: Scenario, time: number): number {
	const {dusk, dark} = getShares(scenario);

	// a hair more: the seconds of a sunrise are not one step short of it
	return Math.max(0, time / getDaySeconds(scenario) - dusk - dark + 1e-9);
}

/**
 * The seconds to go on with after a game was kept. They were counted in days of the length the file had then: with another one they
 * would be another hour than the story is at, so the story has the word
 */
export function resumeTime(scenario: Scenario, time: number, progress: Story): number {
	const day = getDay(progress);

	return Math.abs(timeToDay(scenario, time) - day) > 2 / StepsPerDay ? dayToTime(scenario, day) : time;
}

/** 估：the lamps of the street are still on, so what one carries is only a small light of one's own (25 in a dead town) */
const SmallLight = 6;

/**
 * What the story sets over src/resources/config.json: the length of its days, and a town where everybody is alive and
 * the player healthy, with nothing in the hands and no raincoat. Without power one carries the light of the other games (W6)
 */
export function getStoryTuning(scenario: Scenario, hasPower: boolean = true): Record<string, Record<string, number>> {
	const {dusk, dark} = getShares(scenario);

	return {
		game: {daySeconds: getDaySeconds(scenario), duskShare: dusk, darkShare: dark, coatBlocks: 0},
		...(hasPower ? {light: {flashlightPower: SmallLight}} : {}),
		start: {day: 0, hotDead: 0, homeDead: 0, ruralDead: 0, weeklyRise: 0, billhook: 0, pistol: 0, rounds: 0}
	};
}

/** 「第 0 天 05:30」: the number goes up at sunrise, as the days of the story do. Only right with the tuning above */
export function storyClock(scenario: Scenario, time: number): string {
	const at = Math.floor(minutes(time) + 1e-6) % (24 * 60);
	const two = (value: number): string => String(value).padStart(2, '0');

	return `第 ${Math.floor(timeToDay(scenario, time))} 天 ${two(Math.floor(at / 60))}:${two(at % 60)}`;
}
