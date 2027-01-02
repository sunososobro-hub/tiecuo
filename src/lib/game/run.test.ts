import * as config from '~/resources/config.json';
import {applyRun, askedCourse, courseSearch, getBestKey, getRunStart, keepBest, readBest, RunRules, toClock, toWay, wantsRun} from './run';

afterEach(() => applyRun());

const storage = (): Storage => {
	const kept = new Map<string, string>();

	return {getItem: (key: string): string => kept.get(key) ?? null, setItem: (key: string, value: string): void => void kept.set(key, value)} as unknown as Storage;
};

test('config.json says what is taken off, and where the first way goes', () => {
	applyRun(config.run);
	expect(Object.fromEntries(Object.entries(RunRules.faults).map(([name, {once, each}]) => [name, [once, each]]))).toEqual({line: [5, 2], off: [3, 0], bump: [10, 0], fall: [15, 0]});
	expect(RunRules.courses[0]).toMatchObject({id: 'tai7yi', from: {lat: 24.84278, lon: 121.33326}});

	applyRun({count: -1, full: 50, faults: {line: {once: 7, each: 'x', nobody: 3}, other: {once: 1}}, courses: [{id: 'a', name: 'b', from: [0, 0], to: [25, 121]}]});
	expect([RunRules.count, RunRules.full, RunRules.faults.line.once, RunRules.faults.line.each, RunRules.faults.off.once]).toEqual([3, 50, 7, 2, 3]);
	expect(RunRules.faults.line).not.toHaveProperty('nobody');
	// a place that is none: the usual way
	expect(RunRules.courses[0].id).toBe('tai7yi');
});

test('a way somebody chose is in the address, and is the same one again', () => {
	const course = {from: {lat: 25.0341, lon: 121.5645}, to: {lat: 25.0402, lon: 121.5501}};
	const search = courseSearch(course);

	expect(askedCourse(search)).toEqual(course);
	expect(getRunStart(search)).toEqual(course.from);
	expect([wantsRun(search), wantsRun('?mode=relax'), askedCourse('?mode=race'), askedCourse('?mode=race&run=1,2,3,4')]).toEqual([true, false, null, null]);
	expect(getRunStart('?mode=race')).toEqual(RunRules.courses[0].from);
	expect(courseSearch(RunRules.courses[0])).toBe('?mode=race');
});

test('the best one is kept for every way and every help in the bends on its own', () => {
	const kept = storage();
	const [course] = RunRules.courses;

	keepBest(kept, getBestKey(course, 'easy'), {score: 80, seconds: 300});
	keepBest(kept, getBestKey(course, 'hard'), {score: 60, seconds: 200});
	keepBest(kept, getBestKey(course, 'easy'), {score: 90, seconds: 310});
	expect(readBest(kept, getBestKey(course, 'easy'))).toEqual({score: 90, seconds: 310});
	expect(readBest(kept, getBestKey(course, 'hard'))).toEqual({score: 60, seconds: 200});
	expect(readBest(kept, getBestKey(course, 'standard'))).toBeNull();
	kept.setItem('tiecuo-runs', '{broken');
	expect(readBest(kept, getBestKey(course, 'easy'))).toBeNull();
});

test('time and way are written as one reads them', () => {
	expect([toClock(0), toClock(7.36), toClock(247.39), toClock(3600)]).toEqual(['0:00.0', '0:07.3', '4:07.3', '60:00.0']);
	expect([toWay(3240), toWay(423)]).toEqual(['3.2 公里', '420 公尺']);
});
