import {createHealth} from "./health";
import {createSurvivor, wantsFood} from "./hunger";
import {createStash} from "./stash";
import {describeStatus, StatusOf} from "./status";

const base = (): StatusOf => ({
	survivor: createSurvivor(), health: createHealth(), stash: createStash(), arms: {}, homeArms: {},
	away: 1136.4, atHome: false, boarded: false, lit: false, day: 100
});

test('the line has the day and the stomach only; the rest is in the rows', () => {
	const {line, warnings, rows} = describeStatus({...base(), arms: {knife: 1}});

	expect(line).toBe('第 1 天　飽足 100%');
	expect(warnings).toEqual([]);
	expect(rows).toContainEqual(['乾糧', '2']);
	expect(rows).toContainEqual(['身上', '菜刀 1']);
	expect(rows).toContainEqual(['位置', '離家 1136 公尺']);
});

test('hunger and wounds come up by themselves', () => {
	const hungry = {...createSurvivor(), food: 0.2};

	expect(describeStatus({...base(), survivor: hungry}).warnings).toEqual(['快餓昏了，吃點東西']);
	expect(describeStatus({...base(), survivor: {...hungry, meals: 0}}).warnings).toEqual(['快餓昏了，去找吃的']);
	expect(describeStatus({...base(), health: {wound: 'cut', left: 100, medicine: 0}}).warnings[0]).toContain('割傷');
});

test('the dead are told how it ended and nothing else', () => {
	expect(describeStatus({...base(), survivor: {...createSurvivor(), food: 0}})).toEqual({line: '你餓死了。活到第 1 天。', warnings: [], rows: []});
});

test('eating is offered once a meal is not half wasted', () => {
	expect(wantsFood(createSurvivor())).toBe(false);
	expect(wantsFood({...createSurvivor(), food: 0.37})).toBe(true);
	expect(wantsFood({...createSurvivor(), food: 0.37, meals: 0})).toBe(false);
	expect(wantsFood({...createSurvivor(), food: 0})).toBe(false);
});
