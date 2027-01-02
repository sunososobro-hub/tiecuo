// Sleeping in the survival story (#1148, W8): from when to when, and what wakes one up. Nothing is reckoned for the time slept through:
// the same game goes on, only faster (Sleeper.ts), so that hunger, thirst, the door, the dead, those at the door and those in the back
// room come out as they would have for somebody who lay awake. Pure rules
// 自己寫 睡覺：partmoor 沒有跳時間的零件，要補什麼也只有這個劇本知道
import {DAWN, DUSK} from "../../../street/story";
import {getDay, getLightShare, isDark, Story} from "./progress";
import type {Scenario} from "./scenario";

/** `sleep` of outbreak.json */
export interface SleepNumbers {
	/** The hour of the clock at which one gets up by oneself */
	until: number;
	/** So many seconds of the game go by in one second of sleep */
	pace: number;
	/** Does somebody who knocks at the door wake one up */
	knockWakes: boolean;
	/** Hunger or thirst does, once only this share is left */
	needs: number;
}

/** Why one is awake again */
export type Woken = 'morning' | 'self' | 'banged' | 'turned' | 'knocked' | 'hungry' | 'thirsty' | 'hurt';
export const Wakings: Woken[] = ['morning', 'self', 'banged', 'turned', 'knocked', 'hungry', 'thirsty', 'hurt'];

/** The hour (5.5 is sunrise) as the share of a day of the story that has gone by then */
export function hourToShare(scenario: Scenario, hour: number): number {
	const light = getLightShare(scenario);
	const [dawn, dusk] = [DAWN / 60, DUSK / 60];
	const since = (hour - dawn + 24) % 24;

	return since < dusk - dawn ? since / (dusk - dawn) * light : light + (since - (dusk - dawn)) / (24 - dusk + dawn) * (1 - light);
}

/** The day, with its share, on which one who lies down now in the dark gets up by oneself */
export function getWakeDay(scenario: Scenario, day: number): number {
	const wanted = Math.floor(day) + hourToShare(scenario, scenario.outbreak.sleep.until);

	return wanted > day ? wanted : wanted + 1;
}

/** The night it all comes to: nobody sleeps through that. Over once it has got light */
export function isLastNight({stages}: Scenario, story: Story): boolean {
	const {nightOf} = stages[stages.length - 2].until;

	return !story.over && (story.stage === stages.length - 1 || nightOf !== undefined && Math.floor(getDay(story)) >= nightOf);
}

/** `null`: one may sleep now */
export const whyAwake = (scenario: Scenario, story: Story): 'light' | 'lastNight' | null => (
	!isDark(scenario, getDay(story)) ? 'light' : isLastNight(scenario, story) ? 'lastNight' : null
);

/** What is known of the house and of oneself in this moment */
export interface SleepNow {
	day: number;
	/** They are at the front door, or it is broken and one of them is in the house */
	isBanging: boolean;
	/** How many in the house have turned so far, those behind the shut door too */
	turned: number;
	/** Somebody waits at the door */
	isKnocking: boolean;
	/** Shares that are left */
	food: number;
	water: number;
	hp: number;
}

/** What wakes one who fell asleep while it was as in `before`; null: sleeps on */
export function getWaking({outbreak: {sleep}}: Scenario, wakeDay: number, before: SleepNow, now: SleepNow): Woken | null {
	return now.hp < before.hp ? 'hurt' :
		now.isBanging ? 'banged' :
			now.turned > before.turned ? 'turned' :
				sleep.knockWakes && now.isKnocking && !before.isKnocking ? 'knocked' :
					now.food <= sleep.needs && before.food > sleep.needs ? 'hungry' :
						now.water <= sleep.needs && before.water > sleep.needs ? 'thirsty' :
							now.day >= wakeDay ? 'morning' : null;
}

/** Everything wrong with `sleep` of outbreak.json, a line for each */
export function findSleepMistakes(sleep: any): string[] {
	const Ranges: Record<string, [number, number]> = {until: [0, 12], pace: [2, 120], needs: [0, 0.5]};
	const found = Object.keys(sleep ?? {}).filter(key => !(key in Ranges) && key !== 'knockWakes').map(key => `outbreak.sleep：不認得「${key}」`);

	for (const [key, [least, most]] of Object.entries(Ranges)) {
		if (!(typeof sleep?.[key] === 'number' && sleep[key] >= least && sleep[key] <= most)) {
			found.push(`outbreak.sleep.${key}：${JSON.stringify(sleep?.[key])} 要在 ${least}～${most}`);
		}
	}

	if (typeof sleep?.knockWakes !== 'boolean') {
		found.push('outbreak.sleep.knockWakes：要是 true 或 false');
	}

	return found;
}
