import {DAY, minutes} from "../../../street/story";
import {isNight} from "../night";
import {readGame, SaveKey, writeGame} from "../save";
import {applyTuning, nobodyAlive, setOwnTuning, Tuning} from "../tuning";
import {createSurvivor} from "../hunger";
import type {Storage} from "../slots";
import {dayToTime, getStoryTuning, resumeTime, storyClock, timeToDay} from "./clock";
import {createStoryStorage, offStorySearch, readStoryDay, wantsStory} from "./entry";
import {advanceStory, createStory, getDaySeconds, getLightShare, isDark} from "./progress";
import {getSurvival} from "./survival";
import * as config from "~/resources/config.json";

const scenario = getSurvival();
const Light = getLightShare(scenario);

afterEach(() => setOwnTuning(null));

test('only ?story=survival asks for it, and ?survival is something else', () => {
	expect(wantsStory('?story=survival')).toBe(true);
	expect(wantsStory('?debug&story=survival')).toBe(true);

	for (const other of ['', '?survival', '?survival=1', '?story', '?story=1', '?menu=1']) {
		expect([other, wantsStory(other)]).toEqual([other, false]);
		expect(offStorySearch(other)).toBe(other);
	}

	expect(offStorySearch('?story=survival')).toBe('');
	expect(offStorySearch('?engine=old&story=survival')).toBe('?engine=old');
	expect(readStoryDay('?story=survival&debug&day=1.5')).toBe(1.5);
	expect(readStoryDay('?day=0')).toBe(0);

	for (const none of ['', '?day=', '?day=9', '?day=-1', '?day=x']) {
		expect([none, readStoryDay(none)]).toEqual([none, null]);
	}
});

test('the hour on the screen, the dark and the day of the story are the same moment, all day long', () => {
	setOwnTuning(getStoryTuning(scenario));
	expect(DAY).toBe(getDaySeconds(scenario));
	expect(storyClock(scenario, dayToTime(scenario, 0))).toBe('第 0 天 05:30');
	expect(storyClock(scenario, dayToTime(scenario, Light))).toBe('第 0 天 18:30');
	expect(storyClock(scenario, dayToTime(scenario, 0.999))).toMatch(/^第 0 天 05:2/);
	expect(storyClock(scenario, dayToTime(scenario, 1))).toBe('第 1 天 05:30');

	// 13 hours of light, then 11 hours of dark
	for (let day = 0.005; day < 6; day += 0.01) {
		const time = dayToTime(scenario, day);
		const part = day % 1;
		const hour = (5.5 + (part < Light ? part / Light * 13 : 13 + (part - Light) / (1 - Light) * 11)) % 24;

		expect(timeToDay(scenario, time)).toBeCloseTo(day, 6);
		expect(minutes(time) / 60).toBeCloseTo(hour, 5);
		expect([day, isNight(time, DAY)]).toEqual([day, isDark(scenario, day)]);
	}
});

test('config.json that comes later does not take the day of the story away; without the story it is as before', () => {
	const {tuning} = config;
	const read = (): string => JSON.stringify([Tuning, DAY, minutes(100)]);

	applyTuning(tuning);
	const usual = read();
	expect(DAY).toBe(240);
	expect(nobodyAlive()).toBe(true);

	setOwnTuning(getStoryTuning(scenario));
	expect(DAY).toBe(getDaySeconds(scenario));
	applyTuning({...tuning, game: {...tuning.game, daySeconds: 300, sightDay: 20}});
	expect(DAY).toBe(getDaySeconds(scenario));
	expect(Tuning.game.darkShare).toBeCloseTo(1 - Light, 9);
	expect(Tuning.game.coatBlocks).toBe(0);
	expect(Tuning.start.pistol).toBe(0);
	expect(nobodyAlive()).toBe(false);
	// what the story does not set still comes from there
	expect(Tuning.game.sightDay).toBe(20);

	setOwnTuning(null);
	applyTuning(tuning);
	expect(read()).toBe(usual);
});

function createStorage(): Storage & {kept: Map<string, string>} {
	const kept = new Map<string, string>();

	return {kept, getItem: key => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: key => void kept.delete(key)};
}

const game = (story: number): Parameters<typeof writeGame>[0] => ({
	survivor: createSurvivor(), stash: {meals: 0, water: 0, medicine: 0}, arms: {}, homeArms: {}, taken: {}, home: {x: 1, z: 2}, story, savedAt: 5
});

test('the kept story and the kept zombie game do not see each other', () => {
	const browser = createStorage();
	const own = createStoryStorage(browser);
	browser.setItem(SaveKey, writeGame(game(100)));
	expect(own.getItem(SaveKey)).toBeNull();

	own.setItem(SaveKey, writeGame(game(700)));
	expect(readGame(browser.getItem(SaveKey)).story).toBe(100);
	expect(readGame(own.getItem(SaveKey)).story).toBe(700);

	own.removeItem(SaveKey);
	expect(readGame(browser.getItem(SaveKey)).story).toBe(100);
	expect([...browser.kept.keys()]).toEqual([SaveKey]);
});

test('a story goes on from the save as if nothing had been', () => {
	const whole = createStory(scenario, 9);
	advanceStory(scenario, whole, 1.3);
	const {survival} = readGame(writeGame({...game(900), survival: {progress: whole, read: ['attack']}}));

	expect(survival).toEqual({progress: whole, read: ['attack']});
	advanceStory(scenario, survival.progress, 3);
	advanceStory(scenario, whole, 3);
	expect(survival.progress).toEqual(whole);

	// a damaged one is left out, and a game of before has none
	const broken: any = JSON.parse(JSON.stringify(whole));
	delete broken.areas.city.begun;
	expect(readGame(writeGame({...game(900), survival: {progress: broken, read: []}})).survival).toBeUndefined();
	expect('survival' in readGame(writeGame(game(900)))).toBe(false);
});

test('a game kept while the days had another length goes on at the hour its story is at, and any other exactly where it was', () => {
	const older = {...scenario, outbreak: {...scenario.outbreak, time: {...scenario.outbreak.time, lightSeconds: 480, darkSeconds: 240}}};

	for (const day of [0, 0.3, 1.9, 3.42, 5.8]) {
		const progress = createStory(older, 4);
		const time = dayToTime(older, day) + 1;
		advanceStory(older, progress, timeToDay(older, time));

		expect(timeToDay(scenario, resumeTime(scenario, time, progress))).toBeCloseTo(progress.step / 96, 6);
		expect(resumeTime(older, time, progress)).toBe(time);
	}
});
