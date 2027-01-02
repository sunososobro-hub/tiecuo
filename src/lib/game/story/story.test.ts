import {getBite} from "./outbreak";
import {
	advanceStory, countOutbreak, createStory, getBelievers, getDay, getDaySeconds, getEmptiest, getEvents, getLightShare, getManners,
	getStage, isDark, Story, warnArea
} from "./progress";
import {findMistakes, readScenario, Scenario} from "./scenario";
import {getSurvival} from "./survival";

const copy = (change: (scenario: Scenario) => void = (): void => {}): Scenario => {
	const {outbreak, stages, events} = getSurvival();
	const changed = JSON.parse(JSON.stringify({outbreak, stages, events}));
	change(changed);

	return changed;
};
const play = (scenario: Scenario, day = 7): Story => {
	const story = createStory(scenario);
	advanceStory(scenario, story, day);

	return story;
};
const mistakes = (change: (scenario: any) => void): string[] => {
	const {outbreak, stages, events} = copy(change);

	return findMistakes(outbreak, stages, events);
};
const names = ['calm', 'panic', 'rush', 'lawless', 'firstNight'];
const slow = (scenario: Scenario): void => {
	scenario.outbreak.incubation = {least: 6, mean: 12, most: 24};
};

test('from day 0 to the dawn of day 6 it goes through the five stages in order, each by its own condition', () => {
	const scenario = getSurvival();
	const story = createStory(scenario);
	const seen: string[] = [];

	while (!story.over) {
		const {id} = getStage(scenario, story);

		if (seen[seen.length - 1] !== id) {
			seen.push(id);
		}

		advanceStory(scenario, story, getDay(story) + 0.02);
		expect(getDay(story)).toBeLessThan(7);
	}

	expect(seen).toEqual(names);
	expect(getDay(story)).toBe(6);
	// none of them had to wait for its latest day: those are only a safety net
	story.stageDays.slice(1).forEach((day, i) => expect(day).toBeLessThan(scenario.stages[i].latest));
	expect(story.ahead).toBe(0);
	// the days of the table in docs/survival-story.md
	expect(story.stageDays[1]).toBeGreaterThan(1);
	expect(story.stageDays[2]).toBeGreaterThan(2);
	expect(story.stageDays[3]).toBeGreaterThan(3);
	expect(isDark(scenario, story.stageDays[4])).toBe(true);
	expect(Math.floor(story.stageDays[4])).toBe(5);
});

test('a day is 14 minutes, 10 of them light, and begins with the light', () => {
	const scenario = getSurvival();
	expect(getDaySeconds(scenario)).toBe(840);
	expect(getLightShare(scenario)).toBeCloseTo(5 / 7);
	expect([0, 0.6, 0.72, 0.99, 1].map(day => isDark(scenario, day))).toEqual([false, false, true, true, false]);
});

test('a longer incubation moves the stages back, never past their latest day', () => {
	const usual = play(getSurvival());
	const scenario = copy(slow);
	const later = play(scenario);

	for (const i of [1, 2, 3]) {
		expect(later.stageDays[i]).toBeGreaterThan(usual.stageDays[i]);
	}

	for (const hours of [1.2, 2, 4, 10, 30]) {
		const changed = copy(({outbreak}) => {
			outbreak.incubation = {least: 3 * hours, mean: 6 * hours, most: 12 * hours};
		});
		const story = play(changed);
		expect(story.stageDays).toHaveLength(5);
		story.stageDays.slice(1).forEach((day, i) => expect(day).toBeLessThanOrEqual(changed.stages[i].latest));
		expect(story.over).toBe(true);
	}
});

test('when the latest day ends a stage, what it waited for has happened', () => {
	const scenario = copy(({outbreak}) => {
		outbreak.incubation = {least: 60, mean: 72, most: 100};
		outbreak.shops.buyPerDay = 0;
		outbreak.police.fallPerDay = 0;
	});
	const story = createStory(scenario);
	advanceStory(scenario, story, 1.5);
	expect(getStage(scenario, story).id).toBe('panic');
	expect(getBelievers(scenario, story, 'city')).toBeGreaterThanOrEqual(0.5);
	advanceStory(scenario, story, 2.5);
	expect(getStage(scenario, story).id).toBe('rush');
	expect(getEmptiest(scenario, story.areas.city)).toBeCloseTo(0);
	advanceStory(scenario, story, 4);
	expect(getStage(scenario, story).id).toBe('lawless');
	expect(story.police).toBeLessThanOrEqual(0.1);
});

test('the pace of the frames, a night slept through and a save change nothing', () => {
	const scenario = getSurvival();
	const once = play(scenario, 4.3);
	let often = createStory(scenario);

	for (let day = 0; day < 4.3; day += 0.0037) {
		advanceStory(scenario, often, day);
		often = JSON.parse(JSON.stringify(often));
	}

	advanceStory(scenario, often, 4.3);
	expect(often).toEqual(once);
	advanceStory(scenario, often, 2);
	expect(often).toEqual(once);
});

test('order, shelves and police only fall, and the city is ahead of the country', () => {
	const scenario = getSurvival();
	const story = createStory(scenario);
	const {city, suburb} = story.areas;
	let before = JSON.parse(JSON.stringify(story)) as Story;

	for (let day = 0; day <= 6; day += 0.05) {
		advanceStory(scenario, story, day);
		expect(story.police).toBeLessThanOrEqual(before.police);

		for (const id of ['city', 'suburb']) {
			expect(story.areas[id].order).toBeLessThanOrEqual(before.areas[id].order);
			expect(story.areas[id].order).toBeGreaterThanOrEqual(0);
			expect(story.areas[id].shelves).toBeLessThanOrEqual(before.areas[id].shelves);
		}

		expect(city.order).toBeLessThanOrEqual(suburb.order + 5);
		before = JSON.parse(JSON.stringify(story));
	}

	const day = story.stageDays[1];
	const early = play(scenario, day);
	const late = play(scenario, day + 1);
	expect(getBelievers(scenario, early, 'city')).toBeGreaterThanOrEqual(0.5);
	expect(getBelievers(scenario, early, 'suburb')).toBeLessThan(0.05);
	expect(getBelievers(scenario, late, 'suburb')).toBeCloseTo(getBelievers(scenario, early, 'city'));
});

test('each stage ends with the manners its order stands for', () => {
	const scenario = getSurvival();
	const {stageDays} = play(scenario);
	const at = (day: number, area: string): string => getManners(play(scenario, day - 0.02).areas[area].order);
	expect([...stageDays.slice(1), 6].map(day => at(day, 'city'))).toEqual(['orderly', 'hoarding', 'looting', 'lawless', 'lawless']);
	expect([...stageDays.slice(1), 6].map(day => at(day, 'suburb'))).toEqual(['orderly', 'orderly', 'looting', 'lawless', 'lawless']);
	expect([100, 70, 69, 40, 39, 15, 14, 0].map(getManners)).toEqual([
		'orderly', 'orderly', 'hoarding', 'hoarding', 'looting', 'looting', 'lawless', 'lawless'
	]);
});

test('people warned by the player hoard earlier, in their own area only', () => {
	const scenario = getSurvival();
	const plain = play(scenario, 2);
	const warned = createStory(scenario);
	advanceStory(scenario, warned, 1);
	warnArea(warned, 'suburb', 0.5);
	advanceStory(scenario, warned, 2);
	expect(warned.areas.suburb.order).toBeLessThan(plain.areas.suburb.order);
	expect(warned.areas.suburb.shelves).toBeLessThan(plain.areas.suburb.shelves);
	expect(warned.areas.suburb.begun.hoarding).toBeLessThan(plain.areas.suburb.begun.hoarding ?? Infinity);
	expect(warned.areas.city).toEqual(plain.areas.city);
	expect(warned.stageDays).toEqual(plain.stageDays);
});

test('everything happens where the player lives, and in the order the street goes down', () => {
	const scenario = getSurvival();
	const {begun} = play(scenario).areas[scenario.outbreak.homeArea];
	expect(scenario.events.map(({id}) => id).filter(id => begun[id] === undefined)).toEqual([]);

	const street = ['deliveryStops', 'garbageStops', 'noSignal', 'blackout', 'waterStops'].map(id => begun[id]);
	expect(street).toEqual([...street].sort((a, b) => a - b));
	expect(begun.blackout - begun.outageNotice).toBeGreaterThanOrEqual(2);
	expect(new Set(scenario.events.map(({by}) => by))).toEqual(new Set(['W2', 'W3', 'W4', 'W5', 'W6', 'W8']));
});

test('events end with their last stage, and those of the night are gone by day', () => {
	const scenario = getSurvival();
	const story = createStory(scenario);
	const now = (day: number): string[] => {
		advanceStory(scenario, story, day);

		return getEvents(scenario, story, 'suburb').map(({id}) => id);
	};
	expect(now(0.5)).toEqual(expect.arrayContaining(['fullShelves', 'garbageTruck', 'breakfastOpen']));
	expect(now(3.5)).not.toContain('bittenStrays');
	expect(now(3.8)).toContain('bittenStrays');
	expect(now(4.2)).not.toContain('bittenStrays');
	// it still comes on the third day; from when on it does not is `garbageStops`
	expect(now(4.2)).not.toContain('garbageTruck');
	expect(now(5.8)).toEqual(expect.arrayContaining(['firstHorde', 'holdUntilDawn', 'blackout', 'waterStops']));
});

test('everybody bitten has hours of their own: 3 to 12, 6 on the average, the neck fast and the limbs slow', () => {
	const {outbreak} = getSurvival();
	const all = Array.from({length: 4000}, (_, i) => getBite(outbreak, 7, `person${i}`));
	const mean = (where?: string): number => {
		const hours = all.filter(bite => !where || bite.where === where).map(bite => bite.hours);

		return hours.reduce((a, b) => a + b, 0) / hours.length;
	};
	expect(Math.min(...all.map(({hours}) => hours))).toBeGreaterThanOrEqual(3);
	expect(Math.max(...all.map(({hours}) => hours))).toBeLessThanOrEqual(12);
	expect(Math.abs(mean() - 6)).toBeLessThan(0.15);
	expect(mean('neck')).toBeLessThan(mean('body'));
	expect(mean('body')).toBeLessThan(mean('limb'));
	expect(all.filter(({where}) => where === 'limb').length / all.length).toBeCloseTo(0.5, 1);

	expect(getBite(outbreak, 7, 'person1')).toEqual(all[1]);
	expect(getBite(outbreak, 8, 'person1').hours).not.toBe(all[1].hours);
	expect(getBite(outbreak, 7, 'person1', 'limb').where).toBe('limb');
	expect(getBite(outbreak, 7, 'person1', 'limb').hours).toBeGreaterThan(getBite(outbreak, 7, 'person1', 'neck').hours);
});

test('until day 5 next to nobody is infected: the change has to be shown by people, not by the dead', () => {
	const scenario = getSurvival();
	const {bitten, turned, fled} = countOutbreak(scenario, 5);
	expect(bitten).toBeGreaterThan(1000);
	expect(bitten / scenario.outbreak.people).toBeLessThan(0.001);
	expect(turned).toBeLessThan(bitten);
	expect(fled).toBeCloseTo(bitten * 0.03);
	// in the end there is nobody left to bite
	expect(countOutbreak(scenario, 30).bitten / scenario.outbreak.people).toBeGreaterThan(0.99);
	expect(countOutbreak(scenario, 30).bitten).toBeLessThanOrEqual(scenario.outbreak.people);
});

test('the shipped files have no mistakes', () => {
	expect(mistakes((): void => {})).toEqual([]);
	expect(getSurvival().stages.map(({id}) => id)).toEqual(names);
});

/** The files with one place changed; without a value it is left out */
const broken = (path: string, value?: unknown): string => mistakes(scenario => {
	const keys = path.split('.');
	const last = keys.pop();
	keys.reduce((at, key) => at[key], scenario)[last] = value;
}).join('\n');
const [calm, panic, rush, ...rest] = getSurvival().stages;
const [first, second, ...others] = getSurvival().events;

test.each<[string, string, unknown, string]>([
	['two stages swapped', 'stages', [calm, rush, panic, ...rest], '階段順序不對'],
	['latest days not one after the other', 'stages.2.latest', 2.5, 'stages.rush.latest'],
	['order going up again', 'stages.3.order', 80, 'stages.lawless.order'],
	['a stage twice', 'stages.1.id', 'calm', '「calm」重複'],
	['no stages', 'stages', [], '一個階段都沒有'],
	['an unknown condition of a stage', 'stages.0.until', {beleivers: 0.5}, '沒有「beleivers」這個條件'],
	['a condition no stage can be made to end by', 'stages.0.until', {orderBelow: 50}, '沒有「orderBelow」這個條件'],
	['two conditions of a stage', 'stages.0.until', {believers: 0.5, day: 1}, '只能寫一個條件'],
	['no condition of a stage', 'stages.0.until', undefined, '沒寫條件'],
	['an unknown condition of an event', 'events.0.when', {weather: 1}, '沒有「weather」這個條件'],
	['an unknown event to wait for', 'events.0.when', {after: ['nothing', 1]}, '沒有「nothing」這個事件'],
	['events that wait for each other', 'events', [
		{...first, when: {after: [second.id, 1]}}, {...second, when: {after: [first.id, 1]}}, ...others
	], '繞一圈等到自己'],
	['an unknown stage of an event', 'events.0.from', 'boredom', '沒有「boredom」這個階段'],
	['an event that ends before it begins', 'events.0', {...first, from: 'rush', to: 'calm'}, 'to 比 from 早'],
	['an event twice', 'events.1.id', first.id, '重複'],
	['an event nobody will show', 'events.0.by', 'W9', '.by'],
	['a misspelt field', 'events.0.nihgt', true, '不認得「nihgt」'],
	['a share over 1', 'stages.0.until', {believers: 50}, '0～1'],
	['a number out of its range', 'outbreak.spread.bitesPerDay', -1, 'spread.bitesPerDay'],
	['a number that is text', 'outbreak.news.spreadPerDay', '4', 'news.spreadPerDay'],
	['a number left out', 'outbreak.time.darkSeconds', undefined, 'time.darkSeconds'],
	['a mean outside least and most', 'outbreak.incubation.mean', 20, 'least < mean < most'],
	['shares of the bites not 1', 'outbreak.bites.0.share', 0.5, 'share 加起來要是 1'],
	['an unknown area', 'outbreak.homeArea', 'moon', '沒有「moon」這一區'],
	['people who would come through the house', 'outbreak.home.from', [(getSurvival().outbreak.home.facing + 180) % 360], '大門那一面'],
	['a place outside Taiwan', 'outbreak.home.lat', 48, 'home.lat']
])('caught: %s', (_, path, value, expected) => {
	expect(broken(path, value)).toContain(expected);
});

test('a scenario with mistakes is not read at all', () => {
	expect(() => readScenario({}, [], [], [])).toThrow('一個階段都沒有');
});

// What happens on each day, to be read without the code: SURVIVAL_TABLE=1 npx jest src/lib/game/story
test('the table of the days', () => {
	const scenario = getSurvival();
	const {outbreak, stages, events} = scenario;
	const {homeArea, leadArea, areas} = outbreak;
	const story = createStory(scenario);
	const lines = [
		`| 時間 | 階段 | ${areas[leadArea].name}：相信／秩序／貨架 | ${areas[homeArea].name}（關渡）：相信／秩序／貨架 | 出勤警力 | 全台被咬 | 關渡新發生的事 |`,
		'|---|---|---|---|---|---|---|'
	];
	const light = getLightShare(scenario);
	const percent = (value: number): string => `${Math.round(value * 100)}%`;
	const told = new Set<string>();

	for (let day = 0; day < 6; day++) {
		for (const [name, end] of [['白天', day + light], ['晚上', day + 1]] as [string, number][]) {
			const from = getStage(scenario, story).name;
			// up to the last step before the light changes
			advanceStory(scenario, story, end - 0.011);
			const to = getStage(scenario, story).name;
			const cells = [leadArea, homeArea].map(id => {
				const {order, shelves} = story.areas[id];

				return `${percent(getBelievers(scenario, story, id))}／${Math.round(order)}／${percent(shelves)}`;
			});
			const {begun} = story.areas[homeArea];
			const fresh = events.filter(({id}) => begun[id] !== undefined && !told.has(id)).sort((a, b) => begun[a.id] - begun[b.id]);
			fresh.forEach(({id}) => told.add(id));
			lines.push(`| 第 ${day} 天${name} | ${from === to ? to : `${from} → ${to}`} | ${cells.join(' | ')} | ${percent(story.police)} | ${
				Math.round(countOutbreak(scenario, getDay(story)).bitten).toLocaleString('en')} | ${
				fresh.map(({name: what, by}) => `${what}（${by}）`).join('、') || '—'} |`);
		}
	}

	expect(lines).toHaveLength(14);
	expect(told.size).toBe(events.length);

	if (process.env.SURVIVAL_TABLE) {
		advanceStory(scenario, story, 7);
		const changes = stages.map(({name, latest}, i) => `${name} 第 ${story.stageDays[i].toFixed(2)} 天起（最晚第 ${latest} 天結束）`);
		process.stdout.write(`\n${lines.join('\n')}\n\n${changes.join('；')}；第 ${getDay(story)} 天天亮過關\n`);
	}
});
