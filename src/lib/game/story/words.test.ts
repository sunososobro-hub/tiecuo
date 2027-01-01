import {advanceStory, createStory, Story} from "./progress";
import {getSurvival} from "./survival";
import {fillIn, findWordMistakes, getFeed, getLine, getLineTalk, getMood, getNotices, getWords, Mood, moodOf, Moods, Words} from "./words";

const scenario = getSurvival();
const words = getWords();
const at = (day: number): Story => {
	const story = createStory(scenario);
	advanceStory(scenario, story, day);

	return story;
};
const begunAt = (day: number): Record<string, number> => at(day).areas.suburb.begun;
const people = Array.from({length: 400}, (_, i) => `neighbour ${i}`);

/** How many of the neighbours of an area are in each mood */
function count(day: number, area: string = 'suburb'): Record<Mood, number> {
	const story = at(day);
	const counts = Object.fromEntries(Moods.map(mood => [mood, 0])) as Record<Mood, number>;
	people.forEach(id => counts[moodOf(scenario, story, area, id)]++);

	return counts;
}

test('the words have no mistake, and one put in is found', () => {
	expect(findWordMistakes(words, scenario)).toEqual([]);

	const broken = (change: (copy: Words) => void): string[] => {
		const copy: Words = JSON.parse(JSON.stringify(words));
		change(copy);

		return findWordMistakes(copy, scenario);
	};

	expect(broken(copy => copy.posts[2].event = 'firstAtack')).toHaveLength(1);
	expect(broken(copy => copy.posts[2].video = 'nowhere')).toHaveLength(1);
	expect(broken(copy => copy.posts[2].comments[0].text = '')).toHaveLength(1);
	expect(broken(copy => copy.posts[1].id = copy.posts[0].id)).toHaveLength(1);
	expect(broken(copy => copy.talk.panics = [])).toHaveLength(1);
	expect(broken(copy => delete copy.shop.levels.few)).toHaveLength(1);
	expect(broken(copy => copy.shop.line.hoarding = ['一句'])).toHaveLength(1);
	expect(broken(copy => copy.shop.quarrels[0][0].who = '')).toHaveLength(1);
	expect(broken(copy => copy.fuel.gone = '')).toHaveLength(1);
	expect(broken(copy => copy.town.said.blackOut = '停電了')).toHaveLength(1);
	expect(broken(copy => copy.town.shops.burnt = ['', ''])).toHaveLength(1);
});

test.each([['W2', 7], ['W3', 7], ['W4', 2], ['W5', 2]])('each of the events of %s has something to read or to hear, and the phone tells of it when it begins', (part, count) => {
	const events = scenario.events.filter(({by}) => by === part).map(({id}) => id);
	expect(events).toHaveLength(count as number);

	for (const event of events) {
		expect([event, words.posts.some(post => post.event === event) || event in words.town.said]).toEqual([event, true]);
	}

	const told = new Set(getNotices(words, begunAt(5.9)).map(({post}) => post));
	words.posts.filter(post => post.event).forEach(({id}) => expect(told).toContain(id));
	// each notice at its own time, also those of new words under an older post
	expect(getNotices(words, begunAt(2.5)).map(({key}) => key)).toEqual(expect.arrayContaining(['stockUp', 'ration', 'sale panicBuying']));
	// nothing buzzes for what was there before the game began
	expect(getNotices(words, begunAt(0.02))).toEqual([]);
	expect(getFeed(words, begunAt(0.02)).length).toBeGreaterThan(1);
});

test('under the first video they argue whether it is real while it is calm, and later know the man', () => {
	const comments = (day: number): string => getFeed(words, begunAt(day)).find(({id}) => id === 'attack')
		.comments.map(({text}) => text).join(' ');

	expect(comments(0.6)).not.toContain('AI');
	expect(comments(1)).toContain('AI');
	expect(comments(1)).not.toContain('阿翔');
	expect(comments(1.5)).toContain('阿翔');
	// new words under an older post are told of, and lead there
	expect(getNotices(words, begunAt(1.5)).filter(({post}) => post === 'attack').map(({key}) => key))
		.toEqual(['attack', 'attack fakeOrReal', 'attack sawColleague']);
});

test('the newest post is on top, and none goes away again', () => {
	for (const day of [0.5, 1, 1.5, 2, 4, 6]) {
		const feed = getFeed(words, begunAt(day));
		const days = feed.map(post => post.day);

		expect(days).toEqual([...days].sort((a, b) => b - a));
		getFeed(words, begunAt(day - 0.4)).forEach(({id}) => expect(feed.map(post => post.id)).toContain(id));
	}
});

test('the neighbours go from having heard nothing to being beside themselves, a day after the city', () => {
	expect(count(0.5).unheard).toBe(people.length);

	const first = count(1.4);
	const evening = count(1.9);
	const last = count(3);

	// most still know nothing while the city already believes it
	expect(first.unheard).toBeGreaterThan(people.length * 0.6);
	expect(count(1.4, 'city').panics).toBeGreaterThan(people.length * 0.4);
	expect(evening.unsure).toBeGreaterThan(evening.believes);
	expect(evening.believes).toBeGreaterThan(0);
	expect(last.panics).toBeGreaterThan(people.length * 0.8);

	// the same share believes it a day later than in the city
	const late = scenario.outbreak.areas.suburb.knowsLate;
	expect(count(1 + late)).toEqual(count(1, 'city'));
});

test('one neighbour never calms down again, and every mood has words of its own', () => {
	for (const id of people.slice(0, 40)) {
		let before = 0;

		for (let i = 0; i <= 100; i++) {
			const now = Moods.indexOf(getMood(id, i / 100));
			expect(now).toBeGreaterThanOrEqual(before);
			before = now;
		}

		expect(before).toBe(3);
	}

	const lines = Moods.flatMap(mood => words.talk[mood]);
	expect(new Set(lines).size).toBe(lines.length);

	for (const mood of Moods) {
		const said = [0, 1, 2].map(time => getLine(words, 'somebody', mood, time));
		expect(said[0]).not.toBe(said[1]);
		expect(said[1]).not.toBe(said[2]);
		said.forEach(line => expect(words.talk[mood]).toContain(line));
	}
});

test('at the shops one hears what goes on there: the line, then the ration, then a quarrel, never the same twice in a row', () => {
	const hear = (events: string[]): string[] => [0, 1, 2, 3].map(time => getLineTalk(words, events, time)?.text);

	expect(hear(['fullShelves'])).toEqual([undefined, undefined, undefined, undefined]);
	expect(words.shop.line.hoarding).toEqual(expect.arrayContaining(hear(['hoarding'])));
	expect(words.shop.line.rationing).toEqual(expect.arrayContaining(hear(['hoarding', 'panicBuying', 'rationing'])));
	expect(hear(['rationing', 'queueFights'])[0]).toBe(words.shop.quarrels[0][0].text);

	for (const events of [['hoarding'], ['panicBuying'], ['rationing'], ['queueFights']]) {
		const said = hear(events);
		said.slice(1).forEach((line, i) => expect(line).not.toBe(said[i]));
	}

	// no number of the ration in the words: it is in outbreak.json
	expect(JSON.stringify([words.shop.line, words.posts.find(({id}) => id === 'ration')])).not.toMatch(/[兩二三]份/);
	expect(fillIn(words.fuel.ahead, 3)).toContain('3');
});
