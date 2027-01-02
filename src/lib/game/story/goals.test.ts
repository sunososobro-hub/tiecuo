import {countGoal, findGoalMistakes, getGoal, getGoalDay, GoalNow, listGoals, passGoals} from "./goals";
import {advanceStory, createStory, Story} from "./progress";
import {getSurvival} from "./survival";
import {findWordMistakes, getWords, Words} from "./words";

const scenario = getSurvival();
const words = getWords();
const area = scenario.outbreak.homeArea;
const at = (day: number): Story => {
	const story = createStory(scenario);
	advanceStory(scenario, story, day);

	return story;
};
/** At home with nothing done yet */
const Fresh: GoalNow = {hasPhone: false, away: () => 1100, bought: {}, have: {}, isHome: true, isShut: false, tank: 0.7, hasAnswered: false, trunk: 0, hasSlept: false};
const now = (change: Partial<GoalNow> = {}): GoalNow => ({...Fresh, ...change});
const current = (day: number, kept: string[]): string | undefined => getGoal(scenario, at(day), area, kept)?.id;
const pass = (day: number, kept: string[], change: Partial<GoalNow> = {}): string[] => passGoals(scenario, at(day), area, now(change), kept);

test('the first day goes one thing after the other: the phone, to town, to buy, home again', () => {
	const kept: string[] = [];

	expect(current(0.01, kept)).toBe('phone');
	expect(pass(0.01, kept)).toEqual([]);
	expect(pass(0.02, kept, {hasPhone: true})).toEqual(['phone']);
	expect(current(0.02, kept)).toBe('town');
	// at home, but there is nothing to come home from yet
	expect(kept).not.toContain('back');
	expect(pass(0.2, kept, {away: () => 40, isHome: false})).toEqual(['town']);
	expect(current(0.2, kept)).toBe('buy');
	expect(pass(0.25, kept, {isHome: false, bought: {water: 1}})).toEqual([]);
	expect(pass(0.3, kept, {isHome: false, bought: {water: 1, food: 2}})).toEqual(['buy']);
	// what has been bought goes into the car, so that the bag is free again
	expect(current(0.3, kept)).toBe('trunk');
	expect(pass(0.3, kept, {isHome: false, trunk: 2})).toEqual(['trunk']);
	expect(current(0.3, kept)).toBe('back');
	expect(pass(0.5, kept, {bought: {water: 1, food: 2}})).toEqual(['back']);
	expect(current(0.5, kept)).toBeUndefined();
	expect(listGoals(scenario, at(0.5), area, kept).map(({state}) => state)).toEqual(['done', 'done', 'done', 'done', 'done', 'later']);
});

test('whoever does none of it goes on all the same: each goal is over by itself, and there is one on every day', () => {
	const seen: Record<string, Set<string>> = {};

	for (let day = 0.01; day < 6; day += 0.02) {
		const goal = current(day, []);
		(seen[Math.floor(day)] ??= new Set()).add(goal);
	}

	for (let day = 0; day < 6; day++) {
		expect([day, [...seen[day]].filter(Boolean).length > 0]).toEqual([day, true]);
		// one or two new things a day after the first
		const begun = scenario.goals.filter(({from}) => Math.floor(getGoalDay(scenario, from, at(5.99).areas[area].begun)) === day);
		expect([day, begun.length >= 1, begun.length <= (day === 0 ? 6 : 3)]).toEqual([day, true, true]);
	}

	const list = listGoals(scenario, at(1.5), area, []);
	expect(list.map(({goal}) => goal.id)).toEqual(['stock']);
	expect(listGoals(scenario, at(0.99), area, ['phone']).map(({state}) => state)).toEqual(['done', 'now', 'open', 'missed', 'open', 'open']);
});

test('at the wheel the first one with a place is told, and the phone waits in the list (W8)', () => {
	expect(getGoal(scenario, at(0.1), area, [], true).id).toBe('town');
	expect(getGoal(scenario, at(0.1), area, [], false).id).toBe('phone');
	expect(listGoals(scenario, at(0.1), area, [], true).slice(0, 2).map(({state}) => state)).toEqual(['open', 'now']);
	expect(getGoal(scenario, at(0.1), area, ['town', 'buy'], true).id).toBe('back');
	// nothing with a place: what there is
	expect(getGoal({...scenario, goals: scenario.goals.slice(0, 1)}, at(0.1), area, [], true).id).toBe('phone');
});

test('before it gets dark the house comes first, and on the last night only that it gets light', () => {
	expect(current(2.3, ['stock'])).toBe('fuel');
	expect(current(2.62, [])).toBe('dusk2');
	expect(pass(2.62, [], {isShut: false})).toEqual([]);
	expect(pass(2.62, [], {isShut: true})).toEqual(['dusk2']);
	// with the door shut nobody is sent out again; who did not go in yet is told so
	expect(current(2.55, ['stock', 'knock'])).toBe('fuel');
	expect(current(2.68, ['dusk2', 'stock', 'knock'])).toBeUndefined();
	expect(current(2.95, ['dusk2', 'stock', 'knock'])).toBeUndefined();
	expect(current(3.1, ['dusk2', 'stock', 'knock'])).toBe('fuel');
	expect(pass(2.68, ['dusk2'], {tank: 0.95})).toEqual(['fuel']);
	expect(current(5.3, [])).toBe('ready');
	expect(current(5.8, [])).toBe('dawn');
	expect(pass(5.8, [], {isShut: true})).toEqual([]);
	expect(pass(6, [])).toEqual(['dawn']);
});

test('what is later today is known beforehand, what has been missed is marked, and what waits for an event is not told of', () => {
	const list = listGoals(scenario, at(2.05), area, []);
	const of = (id: string): string | undefined => list.find(({goal}) => goal.id === id)?.state;

	expect(of('dusk2')).toBe('later');
	expect(of('knock')).toBeUndefined();
	expect(listGoals(scenario, at(5.8), area, []).find(({goal}) => goal.id === 'ready').state).toBe('missed');
});

test('how far one is with the shopping stands in the words, never more than is wanted', () => {
	const stock = scenario.goals.find(({id}) => id === 'stock');

	expect(countGoal(stock, now({have: {water: 2.5, food: 9}}))).toEqual({water: '2/4', food: '4/4'});
	expect(words.goals.items.stock[0]).toContain('{water}');
});

test('goals and their words have no mistake, and one put in is found', () => {
	const events = scenario.events.map(({id}) => id);
	const broken = (change: (goals: any) => void): string[] => {
		const copy = JSON.parse(JSON.stringify(scenario.goals));
		change(copy);

		return findGoalMistakes(copy, events);
	};

	expect(findGoalMistakes(scenario.goals, events)).toEqual([]);
	expect(broken(goals => goals[1].id = 'phone')).toEqual([expect.stringContaining('重複')]);
	expect(broken(goals => goals[1].form = {})).toEqual([expect.stringContaining('不認得「form」')]);
	expect(broken(goals => goals[1].from = {after: ['fuelQeue', 1]})).toEqual([expect.stringContaining('沒有「fuelQeue」這個事件')]);
	expect(broken(goals => goals[1].to = {day: 0})).toEqual([expect.stringContaining('to 比 from 早')]);
	expect(broken(goals => goals[1].target = 'school')).toEqual([expect.stringContaining('沒有「school」這個地方')]);
	expect(broken(goals => goals[0].needs = ['buy'])).toEqual([expect.stringContaining('前面沒有「buy」')]);
	expect(broken(goals => goals[2].done = {bougth: {water: 1}})).toEqual([expect.stringContaining('沒有「bougth」這種')]);
	expect(broken(goals => goals[2].done = {bought: {watre: 1}})).toHaveLength(1);
	expect(broken(goals => goals[2].done = {})).toEqual([expect.stringContaining('沒寫怎樣算做到')]);
	expect(broken(goals => goals[0].done = {phone: 1})).toEqual([expect.stringContaining('只能寫 true')]);
	expect(findGoalMistakes(undefined, events)).toEqual(['goals：一個目標都沒有']);

	const wrong = (change: (copy: Words) => void): string[] => {
		const copy: Words = JSON.parse(JSON.stringify(words));
		change(copy);

		return findWordMistakes(copy, scenario);
	};

	expect(wrong(copy => delete copy.goals.items.dusk)).toHaveLength(1);
	expect(wrong(copy => copy.goals.items.school = ['去學校', '那裡安全'])).toEqual([expect.stringContaining('沒有這個目標')]);
	expect(wrong(copy => copy.goals.items.town[0] = '還差 {water}')).toEqual([expect.stringContaining('一個數字')]);
	expect(wrong(copy => copy.goals.intro = '')).toHaveLength(1);
});

test('another day in the file is another day in the game', () => {
	const copy = {...scenario, goals: scenario.goals.map(goal => goal.id === 'stock' ? {...goal, from: {day: 1.5}} : goal)};

	expect(getGoal(scenario, at(1.2), area, [])?.id).toBe('stock');
	expect(getGoal(copy, at(1.2), area, [])).toBeNull();
	expect(getGoal(copy, at(1.6), area, [])?.id).toBe('stock');
});
