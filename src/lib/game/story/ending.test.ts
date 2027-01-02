import {createSurvivor, Survivor} from "../hunger";
import {getEnding, isWonNow} from "./ending";
import {createKnocks, Guest, GuestState, Knocks} from "./knocks";
import {advanceStory, createStory, getDay, Story} from "./progress";
import {getSurvival} from "./survival";

const scenario = getSurvival();
const at = (day: number): Story => {
	const story = createStory(scenario);
	advanceStory(scenario, story, day);

	return story;
};
const guest = (id: string, state: GuestState): Guest => ({id, state, came: 3, since: 3, asked: 1});
const alive = createSurvivor();
const dead = (cause?: Survivor['cause']): Survivor => ({...alive, food: 0, cause});

test('it is won when it gets light after the last night, once, however long one plays on', () => {
	const story = at(5.9);
	let won: number;
	let times = 0;

	for (let day = 5.9; day < 8; day += 0.01) {
		advanceStory(scenario, story, day);

		if (isWonNow(story, alive, won)) {
			won = getDay(story);
			times++;
		}
	}

	expect(times).toBe(1);
	expect(won).toBeCloseTo(6, 1);
	// the days go by after that
	expect(getDay(story)).toBeGreaterThan(7.9);
	// the same game opened again, with what was kept
	expect(isWonNow(JSON.parse(JSON.stringify(story)), alive, won)).toBe(false);
	expect(isWonNow(at(6.1), dead('bitten'), undefined)).toBe(false);
	expect(isWonNow(at(5.95), alive, undefined)).toBe(false);
});

test('what is told: who was let in, who was sent away and what one has heard of them', () => {
	const knocks: Knocks = {
		...createKnocks(),
		guests: [guest('a', 'livesHere'), guest('b', 'sentAway'), guest('c', 'down'), guest('d', 'fled'), guest('e', 'missed'), guest('f', 'left'), guest('g', 'shutIn'), guest('h', 'sentAway')],
		notes: [{post: 'missed', guest: 'e', day: 3}, {post: 'takenIn', guest: 'h', day: 4}]
	};
	const {isWon, cause, takenIn, sentAway} = getEnding(at(6.1), alive, knocks, {});

	expect([isWon, cause]).toEqual([true, null]);
	expect(takenIn).toEqual([{id: 'a', fate: 'livesHere'}, {id: 'c', fate: 'turned'}, {id: 'd', fate: 'fled'}, {id: 'g', fate: 'shutIn'}]);
	expect(sentAway).toEqual([{id: 'b', fate: 'unknown'}, {id: 'h', fate: 'takenIn'}]);
});

test('the dead have not won, whatever day it is, and it is said of what', () => {
	expect(getEnding(at(3.5), dead('bitten'), createKnocks(), {})).toMatchObject({isWon: false, cause: 'bitten'});
	expect(getEnding(at(6.5), dead(), createKnocks(), {})).toMatchObject({isWon: false, cause: 'starved'});
});
