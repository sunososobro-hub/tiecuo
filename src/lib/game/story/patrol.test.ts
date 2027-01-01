import {answerPatrol, findPatrolMistakes, getMembers, getPatrolWay, getVisit, PatrolKept, readPatrol, skipPatrol} from "./patrol";
import {advanceStory, createStory, Story} from "./progress";
import type {Scenario} from "./scenario";
import {getSurvival} from "./survival";

const scenario = getSurvival();
const at = (day: number, which: Scenario = scenario, seed: number = 3): Story => {
	const story = createStory(which, seed);
	advanceStory(which, story, day);

	return story;
};
const due = (day: number, kept: PatrolKept = {}, which: Scenario = scenario): string | null => getVisit(which, at(day, which), 'suburb', kept);
const had = {meals: 5, water: 3};

test('they come with water on the third day, and ask how much there is on the fourth, by day only', () => {
	const met: PatrolKept = {help: {day: 3.1, answer: 'helped'}};

	expect([1.3, 2.4, 2.9].map(day => due(day))).toEqual([null, null, null]);
	expect(due(3.1)).toBe('help');
	expect([3.62, 3.8].map(day => due(day))).toEqual([null, null]);
	expect([3.3, 4.05].map(day => due(day, met))).toEqual([null, null]);
	expect(due(4.35, met)).toBe('ledger');
	// whoever was never at home sees them on that day for the first time
	expect(due(4.35)).toBe('ledger');
	expect(due(5.1, met)).toBe('ledger');
	expect(due(5.1, {...met, ledger: {day: 4.3, answer: 'silent', had, said: null}})).toBeNull();
	expect(due(5.1, {ledger: {day: 4.3, answer: 'silent', had, said: null}})).toBeNull();
	expect(due(6.3, met)).toBeNull();
});

test('the days are those of events.json', () => {
	const early = {...scenario, events: scenario.events.map(event => event.id === 'patrolForms' ? {...event, when: {day: 2.3}} : event)};
	expect(due(2.35)).toBeNull();
	expect(due(2.35, {}, early)).toBe('help');
});

test('the same seed brings the same people from the same side, another one others, and as many as the file says', () => {
	expect(getMembers(scenario, 5)).toEqual(getMembers(scenario, 5));
	expect(getMembers(scenario, 5)).toHaveLength(scenario.outbreak.patrol.people);
	expect(new Set([...getMembers(scenario, 5), ...getMembers(scenario, 6)]).size).toBe(scenario.outbreak.patrol.people * 2);

	const ways = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => getPatrolWay(scenario, seed, 'help'));
	expect(ways).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(seed => getPatrolWay(scenario, seed, 'help')));
	expect(new Set(ways)).toEqual(new Set(scenario.outbreak.home.from));
});

test('what one says is kept as it was said, once, and read again', () => {
	const say = (answer: 'honest' | 'less' | 'silent'): PatrolKept => {
		const kept: PatrolKept = {};
		answerPatrol(scenario, kept, 'ledger', answer, 4.3, had);

		return kept;
	};

	expect(say('honest').ledger).toEqual({day: 4.3, answer: 'honest', had, said: had});
	expect(say('less').ledger.said).toEqual({meals: 2, water: 1});
	expect(say('silent').ledger.said).toBeNull();

	const kept = say('less');
	answerPatrol(scenario, kept, 'ledger', 'honest', 4.4, {meals: 9, water: 9});
	expect(kept.ledger.answer).toBe('less');
	// no answer to another question
	answerPatrol(scenario, kept, 'help', 'honest', 3, had);
	expect(kept.help).toBeUndefined();
	answerPatrol(scenario, kept, 'help', 'helped', 3, had);
	expect(readPatrol(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
	expect(readPatrol({help: {day: 'x', answer: 'helped'}, ledger: {day: 1, answer: 'yes'}})).toEqual({});
	expect(readPatrol(null)).toEqual({});
});

test('a day asked for brings nobody of the days before it', () => {
	expect(skipPatrol(scenario, at(3.05), 'suburb')).toEqual({});
	expect(skipPatrol(scenario, at(4.1), 'suburb').help.answer).toBe('ignored');
	expect(due(4.35, skipPatrol(scenario, at(4.3), 'suburb'))).toBe('ledger');
});

test('mistakes in the file are found', () => {
	const {patrol} = scenario.outbreak;
	expect(findPatrolMistakes(patrol)).toEqual([]);
	expect(findPatrolMistakes({...patrol, people: 9})[0]).toContain('people');
	expect(findPatrolMistakes({...patrol, water: 1.5})[0]).toContain('整數');
	expect(findPatrolMistakes({...patrol, poeple: 1})[0]).toContain('poeple');
	expect(findPatrolMistakes(undefined).length).toBeGreaterThan(0);
});
