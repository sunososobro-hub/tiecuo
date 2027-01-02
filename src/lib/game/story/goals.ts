// What the player of the survival story (#1148, W7) is told to do now: one thing at a time, done by doing it. Nobody is kept from
// anything else, and what is left undone is over by itself. Which goal there is when stands in src/resources/survival/goals.json,
// the words in words.json. Pure rules. 自己寫 目標：tutorial.ts 是進場 40 秒的教學，步驟寫死、沒有地點也不存檔；這裡是一天一份、照劇本事件走
import type {Goods} from "../foraging";
import {getDay, getLightShare, Story} from "./progress";
import type {Condition, Scenario} from "./scenario";

/** Only what can be told beforehand: a day, the dark of a day, or so long after something happened */
export type GoalTime = Pick<Condition, 'day' | 'nightOf' | 'after'>;
export type GoalTarget = 'shop' | 'station' | 'home';
export const GoalTargets: GoalTarget[] = ['shop', 'station', 'home'];

/** All of it has to hold at once */
export interface GoalDone {
	/** Has looked at the phone */
	phone?: true;
	/** So near to the target, metres */
	near?: number;
	/** Got from the shops on this day */
	bought?: Partial<Record<Goods, number>>;
	/** In the bag and at home together */
	have?: Partial<Record<Goods, number>>;
	/** In the house */
	home?: true;
	/** In the house, the front shut and no light to be seen from outside */
	shut?: true;
	/** Share of the tank */
	tank?: number;
	/** Has told somebody at the door what is to become of them */
	answered?: true;
	/** That day has come */
	day?: number;
	/** So many portions in the boots of cars (W8) */
	trunk?: number;
	/** Has slept in this game (W8) */
	slept?: true;
}

export interface Goal {
	id: string;
	/** Of these words in words.json; without it those of its own name */
	words?: string;
	from: GoalTime;
	to: GoalTime;
	/** Counts only once all of these are done */
	needs?: string[];
	done: GoalDone;
	target?: GoalTarget;
}

/** What is known of the player in this moment */
export interface GoalNow {
	hasPhone: boolean;
	/** Metres to the target; null when it is not known where that is */
	away(target: GoalTarget): number | null;
	bought: Partial<Record<Goods, number>>;
	have: Partial<Record<Goods, number>>;
	isHome: boolean;
	isShut: boolean;
	tank: number;
	hasAnswered: boolean;
	trunk: number;
	hasSlept: boolean;
}

/** In the order of the list: it is over, is being done, comes later on this day */
export type GoalState = 'done' | 'missed' | 'now' | 'open' | 'later';

/** Days into the story; null as long as what it waits for has not happened */
export function getGoalDay(scenario: Scenario, {day, nightOf, after}: GoalTime, begun: Record<string, number>): number | null {
	const days = [
		...(day === undefined ? [] : [day]), ...(nightOf === undefined ? [] : [nightOf + getLightShare(scenario)]),
		...(after ? [begun[after[0]] === undefined ? Infinity : begun[after[0]] + after[1]] : [])
	];
	const last = Math.max(...days);

	return Number.isFinite(last) ? last : null;
}

const isOpen = (scenario: Scenario, goal: Goal, day: number, begun: Record<string, number>): boolean => {
	const [from, to] = [getGoalDay(scenario, goal.from, begun), getGoalDay(scenario, goal.to, begun)];

	return from !== null && day >= from && (to === null || day < to);
};

const hasAll = (has: Partial<Record<Goods, number>>, wanted: Partial<Record<Goods, number>> = {}): boolean => (
	Object.entries(wanted).every(([goods, count]) => (has[goods as Goods] ?? 0) >= count)
);

function isDone({done, target}: Goal, now: GoalNow, day: number): boolean {
	return !(
		done.phone && !now.hasPhone ||
		done.near !== undefined && !((now.away(target) ?? Infinity) <= done.near) ||
		!hasAll(now.bought, done.bought) || !hasAll(now.have, done.have) ||
		done.home && !now.isHome || done.shut && !now.isShut ||
		now.tank < done.tank ||
		done.answered && !now.hasAnswered ||
		day < done.day ||
		now.trunk < done.trunk ||
		done.slept && !now.hasSlept
	);
}

/** Notes what has just been done. `kept` are the ids of all that was: plain JSON, it goes with the game. Returns the new ones */
export function passGoals(scenario: Scenario, story: Story, area: string, now: GoalNow, kept: string[]): string[] {
	const day = getDay(story);
	const {begun} = story.areas[area];
	const fresh = scenario.goals.filter(goal => (
		!kept.includes(goal.id) && isOpen(scenario, goal, day, begun) && (goal.needs ?? []).every(id => kept.includes(id)) && isDone(goal, now, day)
	)).map(({id}) => id);

	kept.push(...fresh);

	return fresh;
}

/**
 * The one to do now: the first of the file that is open. Null when there is nothing to do
 * @param isDriving somebody at the wheel is on the way somewhere: the first that has a place goes before the others (W8)
 * From when the house has to be shut until the next morning nobody is sent out to a shop or a filling station, whether it is shut or not (W8)
 */
export function getGoal(scenario: Scenario, story: Story, area: string, kept: string[], isDriving: boolean = false): Goal | null {
	const {begun} = story.areas[area];
	const day = getDay(story);
	const isLate = scenario.goals.some(goal => goal.done.shut && isOpen(scenario, goal, day, begun));
	const open = scenario.goals.filter(goal => (
		!kept.includes(goal.id) && isOpen(scenario, goal, day, begun) && !(isLate && goal.target && goal.target !== 'home')
	));

	return isDriving && open.find(({target}) => target) || open[0] || null;
}

/** Everything of this day, in the order it begins: what is known of it by now */
export function listGoals(scenario: Scenario, story: Story, area: string, kept: string[], isDriving: boolean = false): {goal: Goal; state: GoalState}[] {
	const day = getDay(story);
	const today = Math.floor(day);
	const {begun} = story.areas[area];
	const current = getGoal(scenario, story, area, kept, isDriving);

	return scenario.goals
		.map((goal, at) => ({goal, at, from: getGoalDay(scenario, goal.from, begun), to: getGoalDay(scenario, goal.to, begun)}))
		.filter(({from, to}) => from !== null && from < today + 1 && (to === null || to > today))
		.sort((a, b) => a.from - b.from || a.at - b.at)
		.map(({goal, from, to}) => ({
			goal, state: kept.includes(goal.id) ? 'done' : goal === current ? 'now' : day < from ? 'later' : to !== null && day >= to ? 'missed' : 'open'
		}));
}

/** How far one is with what can be counted, as `{water}` and `{food}` in the words; never more than is wanted */
export function countGoal({done}: Goal, now: Pick<GoalNow, 'bought' | 'have'>): Record<string, string> {
	const [wanted, has] = done.have ? [done.have, now.have] : [done.bought ?? {}, now.bought];

	return Object.fromEntries(Object.entries(wanted).map(([goods, count]) => [goods, `${Math.min(count, Math.floor(has[goods as Goods] ?? 0))}/${count}`]));
}

const Kinds: Record<keyof GoalDone, [number, number] | 'goods' | 'true'> = {
	phone: 'true', near: [1, 1000], bought: 'goods', have: 'goods', home: 'true', shut: 'true', tank: [0, 1], answered: 'true', day: [0, 30],
	trunk: [1, 200], slept: 'true'
};
const Keys: (keyof Goal)[] = ['id', 'words', 'from', 'to', 'needs', 'done', 'target'];

/** Mistakes in goals.json, each with where it is */
export function findGoalMistakes(goals: any, events: string[]): string[] {
	const found: string[] = [];
	const need = (isGood: unknown, text: string): void => {
		if (!isGood) {
			found.push(text);
		}
	};
	const isNumber = (value: unknown, [least, most]: [number, number]): boolean => typeof value === 'number' && value >= least && value <= most;
	const time = (where: string, value: any): void => {
		const names = Object.keys(value ?? {});

		need(names.length === 1, `${where}：要寫一個時間`);
		need(names.every(name => ['day', 'nightOf', 'after'].includes(name)), `${where}：只能用 day、nightOf、after`);
		need(['day', 'nightOf'].every(name => value?.[name] === undefined || isNumber(value[name], [0, 30])), `${where}：要在 0～30`);

		if (value?.after !== undefined) {
			need(events.includes(value.after?.[0]), `${where}.after：沒有「${value.after?.[0]}」這個事件`);
			need(isNumber(value.after?.[1], [0, 30]), `${where}.after：要寫幾天之後`);
		}
	};

	if (!Array.isArray(goals) || !goals.length) {
		return ['goals：一個目標都沒有'];
	}

	goals.forEach((goal, i) => {
		const where = `goals.${goal?.id}`;
		const done = Object.entries<any>(goal?.done ?? {});

		need(typeof goal?.id === 'string' && goal.id, `goals[${i}].id：沒有名字`);
		need(goals.findIndex(other => other?.id === goal?.id) === i, `${where}：重複`);
		Object.keys(goal ?? {}).forEach(key => need(Keys.includes(key as keyof Goal), `${where}：不認得「${key}」`));
		time(`${where}.from`, goal?.from);
		time(`${where}.to`, goal?.to);
		need(!(goal?.to?.day <= goal?.from?.day), `${where}：to 比 from 早`);
		need(goal?.target === undefined || GoalTargets.includes(goal.target), `${where}.target：沒有「${goal?.target}」這個地方`);
		// only what comes before it: two that wait for each other are never done
		(goal?.needs ?? []).forEach((id: string) => need(goals.slice(0, i).some(other => other?.id === id), `${where}.needs：前面沒有「${id}」`));
		need(done.length, `${where}.done：沒寫怎樣算做到`);

		for (const [kind, value] of done) {
			const wanted = Kinds[kind as keyof GoalDone];

			need(wanted, `${where}.done：沒有「${kind}」這種`);

			if (wanted === 'true') {
				need(value === true, `${where}.done.${kind}：只能寫 true`);
			} else if (wanted === 'goods') {
				const counts = Object.entries(value ?? {});
				need(counts.length && counts.every(([goods, count]) => ['water', 'food', 'medicine'].includes(goods) && isNumber(count, [1, 99])), `${where}.done.${kind}：要寫水、乾糧或藥幾份`);
			} else if (wanted) {
				need(isNumber(value, wanted), `${where}.done.${kind}：要在 ${wanted[0]}～${wanted[1]}`);
			}
		}

		need(goal?.done?.near === undefined || goal?.target, `${where}：near 要有 target`);
	});

	return found;
}
