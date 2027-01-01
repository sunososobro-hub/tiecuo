// The neighbourhood watch of the survival story (#1148, W8): when they come to the player's house, who they are, and what is kept of it.
// In this version all of them mean well: they bring water, and later they ask how much one has put away. Nobody takes anything. What the
// player says is only noted, for what comes after day 5. The same seed gives the same people. Pure rules
// 自己寫 巡守隊：跟 knocks.ts 的單一訪客不同，這裡是一群人、兩趟、答案要留著
import {share} from "../ledger";
import {getDay, getLightShare, isDark, Story} from "./progress";
import type {Scenario} from "./scenario";

/** `patrol` of outbreak.json. On which day they come stands in events.json: `patrolForms` and `patrolLedger` */
export interface PatrolNumbers {
	people: number;
	/** Hours on the clock of the story that they stand there when nobody talks to them */
	waitHours: number;
	/** Portions of water they carry in, once */
	water: number;
	/** What somebody who says less than there is admits to, a share */
	lessShare: number;
}

/** They offer to carry water, and ask how much there is in the house */
export const Visits = ['help', 'ledger'] as const;
export type Visit = typeof Visits[number];
const Events: Record<Visit, string> = {help: 'patrolForms', ledger: 'patrolLedger'};

/** Of `help`: had it carried in, or said no. Of `ledger`: the truth, less than that, or nothing. `ignored`: nobody talked to them */
export type Answer = 'helped' | 'declined' | 'honest' | 'less' | 'silent' | 'ignored';
const Answers: Record<Visit, Answer[]> = {help: ['helped', 'declined', 'ignored'], ledger: ['honest', 'less', 'silent', 'ignored']};

interface Goods {
	meals: number;
	water: number;
}

/** Plain JSON, kept with the game */
export interface PatrolKept {
	help?: {day: number; answer: Answer};
	/** With what there was, and what was said there was */
	ledger?: {day: number; answer: Answer; had: Goods; said: Goods | null};
}

/** They have to be gone again before it gets dark: none come later than so many hours before that */
const LastHours = 2;
const DayHours = 13;

/** Which of the two visits is due now. They come one after the other, by day, and never twice */
export function getVisit(scenario: Scenario, story: Story, area: string, kept: PatrolKept): Visit | null {
	const day = getDay(story);
	const {begun} = story.areas[area];
	const light = getLightShare(scenario);

	if (story.over || isDark(scenario, day) || day % 1 > light * (1 - LastHours / DayHours)) {
		return null;
	}

	// whoever was never at home before they ask about the store meets them for the first time then
	return [...Visits].reverse().find(visit => begun[Events[visit]] !== undefined && !kept[visit] && !(visit === 'help' && kept.ledger)) ?? null;
}

/** Names in the book of households: whoever has the same has the same face and is called the same, on both visits */
export const getMembers = (scenario: Scenario, seed: number): string[] => (
	Array.from({length: scenario.outbreak.patrol.people}, (_, i) => `${seed} patrol ${i}/0`)
);

/** From which of the directions of `home.from` they come */
export const getPatrolWay = ({outbreak: {home: {from}}}: Scenario, seed: number, visit: Visit): number => (
	from[Math.min(from.length - 1, Math.floor(share(`${seed} patrol ${visit} way`) * from.length))]
);

/** What somebody says who does not want to say how much it really is */
export const sayLess = ({outbreak: {patrol}}: Scenario, {meals, water}: Goods): Goods => ({
	meals: Math.floor(meals * patrol.lessShare), water: Math.floor(water * patrol.lessShare)
});

/** Notes how one of the visits ended. Only the first answer counts */
export function answerPatrol(scenario: Scenario, kept: PatrolKept, visit: Visit, answer: Answer, day: number, had: Goods): void {
	if (kept[visit] || !Answers[visit].includes(answer)) {
		return;
	}

	if (visit === 'help') {
		kept.help = {day, answer};
	} else {
		const goods = {meals: Math.floor(had.meals), water: Math.floor(had.water)};
		kept.ledger = {day, answer, had: goods, said: answer === 'honest' ? goods : answer === 'less' ? sayLess(scenario, goods) : null};
	}
}

/** Another day was asked for (?debug): whoever should have come before that day was not met, and does not come any more */
export function skipPatrol(scenario: Scenario, story: Story, area: string): PatrolKept {
	const kept: PatrolKept = {};
	const {begun} = story.areas[area];
	const today = Math.floor(getDay(story));

	if (begun[Events.help] !== undefined && Math.floor(begun[Events.help]) < today) {
		kept.help = {day: begun[Events.help], answer: 'ignored'};
	}

	return kept;
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const readGoods = (raw: any): Goods | null => isCount(raw?.meals) && isCount(raw.water) ? {meals: raw.meals, water: raw.water} : null;

/** What was kept; anything in it that makes no sense is left out */
export function readPatrol(raw: any): PatrolKept {
	const isGood = (visit: Visit): boolean => isCount(raw?.[visit]?.day) && Answers[visit].includes(raw[visit].answer);

	return {
		...(isGood('help') ? {help: {day: raw.help.day, answer: raw.help.answer}} : {}),
		...(isGood('ledger') ? {ledger: {
			day: raw.ledger.day, answer: raw.ledger.answer, had: readGoods(raw.ledger.had) ?? {meals: 0, water: 0}, said: readGoods(raw.ledger.said)
		}} : {})
	};
}

/** Everything wrong with `patrol` of outbreak.json, a line for each */
export function findPatrolMistakes(patrol: any): string[] {
	const Ranges: Record<keyof PatrolNumbers, [number, number]> = {people: [1, 4], waitHours: [0.5, 8], water: [0, 12], lessShare: [0, 1]};
	const found = Object.keys(patrol ?? {}).filter(key => !(key in Ranges)).map(key => `outbreak.patrol：不認得「${key}」`);

	for (const [key, [least, most]] of Object.entries(Ranges)) {
		if (!(typeof patrol?.[key] === 'number' && patrol[key] >= least && patrol[key] <= most)) {
			found.push(`outbreak.patrol.${key}：${JSON.stringify(patrol?.[key])} 要在 ${least}～${most}`);
		}
	}

	for (const key of ['people', 'water']) {
		if (patrol?.[key] % 1) {
			found.push(`outbreak.patrol.${key}：要是整數`);
		}
	}

	return found;
}
