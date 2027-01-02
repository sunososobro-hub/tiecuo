// The weather of the survival story (#1148): `weather` of outbreak.json. Blue sky until a day, then the spells of `plan` in turn.
// Rules only; drawing is the page's one weather (app/world/weather/Weather.ts)
import {MostSpells, readPlan, Spell} from "../weather";

export interface SkyNumbers {
	/** The day on which the sky turns, from its sunrise on */
	from: number;
	plan: Spell[];
}

const Blue: Spell[] = [['clear', 0]];

/** What the sky does on this day: the plan to follow, and the day its seconds are counted from */
export const getSky = ({from, plan}: SkyNumbers, day: number): {plan: Spell[]; since: number} => (
	day < from ? {plan: Blue, since: 0} : {plan, since: from}
);

export function findSkyMistakes(sky: any): string[] {
	const found: string[] = [];

	if (!(typeof sky?.from === 'number' && sky.from >= 0 && sky.from <= 6)) {
		found.push('outbreak.weather.from：0 到 6 的天數');
	}

	if (!readPlan(sky?.plan)) {
		found.push(`outbreak.weather.plan：1 到 ${MostSpells} 段 [天氣, 秒數]`);
	}

	return found;
}
