import {setOwnTuning} from "../tuning";
import {dayToTime, getStoryTuning, storyClock} from "./clock";
import {advanceStory, createStory, getLightShare, Story} from "./progress";
import type {Scenario} from "./scenario";
import {findSleepMistakes, getWakeDay, getWaking, hourToShare, isLastNight, SleepNow, whyAwake} from "./sleep";
import {getSurvival} from "./survival";

const scenario = getSurvival();
beforeAll(() => setOwnTuning(getStoryTuning(scenario)));
afterAll(() => setOwnTuning(null));
const light = getLightShare(scenario);
const at = (day: number): Story => {
	const story = createStory(scenario);
	advanceStory(scenario, story, day);

	return story;
};
const until = (hour: number): Scenario => ({...scenario, outbreak: {...scenario.outbreak, sleep: {...scenario.outbreak.sleep, until: hour}}});

test('one sleeps in the dark at any time but on the last night, and after it again', () => {
	for (let day = 0; day < 5; day++) {
		expect([day, whyAwake(scenario, at(day + 0.3))]).toEqual([day, 'light']);
		expect([day, whyAwake(scenario, at(day + light + 0.02))]).toEqual([day, null]);
		expect([day, whyAwake(scenario, at(day + 0.98))]).toEqual([day, null]);
	}

	for (const part of [light + 0.02, 0.8, 0.99]) {
		expect(whyAwake(scenario, at(5 + part))).toBe('lastNight');
	}

	// the fifth day is not over when its stage has not begun yet
	expect(isLastNight(scenario, at(5.1))).toBe(true);
	expect(whyAwake(scenario, at(6.8))).toBeNull();
});

test('the hour in the file is the hour on the clock at which one gets up, on the next morning', () => {
	for (const [hour, clock] of [[5.5, '05:30'], [7, '07:00'], [4, '04:00'], [0, '00:00']] as [number, string][]) {
		for (const day of [2 + light + 0.001, 2.72]) {
			const wake = getWakeDay(until(hour), day);
			expect(wake).toBeGreaterThan(day);
			expect(wake - day).toBeLessThanOrEqual(1);
			expect(storyClock(scenario, dayToTime(scenario, wake + 1e-7)).slice(-5)).toBe(clock);
		}
	}

	expect(getWakeDay(until(5.5), 2.9)).toBe(3);
	expect(hourToShare(scenario, 18.5)).toBeCloseTo(light);
});

describe('what wakes one up', () => {
	const before: SleepNow = {day: 2.7, isBanging: false, turned: 0, isKnocking: false, food: 0.8, water: 1, hp: 1};
	const wake = (now: Partial<SleepNow>, from: Partial<SleepNow> = {}, which: Scenario = scenario): string | null => (
		getWaking(which, 3, {...before, ...from}, {...before, day: 2.8, ...from, ...now})
	);

	test('the morning, the door, somebody who turns in the house, a knock, hunger and thirst', () => {
		expect(wake({})).toBeNull();
		expect(wake({day: 3})).toBe('morning');
		expect(wake({isBanging: true})).toBe('banged');
		expect(wake({turned: 1})).toBe('turned');
		expect(wake({isKnocking: true})).toBe('knocked');
		expect(wake({food: 0.05})).toBe('hungry');
		expect(wake({water: 0.05})).toBe('thirsty');
		expect(wake({hp: 0.7})).toBe('hurt');
	});

	test('not what was so already when one lay down', () => {
		expect(wake({turned: 1}, {turned: 1})).toBeNull();
		expect(wake({isKnocking: true}, {isKnocking: true})).toBeNull();
		expect(wake({food: 0.04}, {food: 0.06})).toBeNull();
	});

	test('a knock does not when the file says so', () => {
		const deaf = {...scenario, outbreak: {...scenario.outbreak, sleep: {...scenario.outbreak.sleep, knockWakes: false}}};
		expect(wake({isKnocking: true}, {}, deaf)).toBeNull();
	});
});

test('mistakes in the file are found', () => {
	const {sleep} = scenario.outbreak;
	expect(findSleepMistakes(sleep)).toEqual([]);
	expect(findSleepMistakes({...sleep, until: 15})[0]).toContain('until');
	expect(findSleepMistakes({...sleep, knockWakes: 'yes'})[0]).toContain('knockWakes');
	expect(findSleepMistakes({...sleep, pase: 2})[0]).toContain('pase');
	expect(findSleepMistakes(undefined).length).toBeGreaterThan(0);
});
