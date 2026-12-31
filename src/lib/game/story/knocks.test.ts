import {feedFamily, isHungry} from "../family";
import {createSurvivor} from "../hunger";
import {readGame, writeGame} from "../save";
import {createStash} from "../stash";
import {
	bring, choose, countLodgers, countSentAway, createKnocks, findKnockMistakes, getArms, getDue, getPerson, getShutHours, getWaiting, Guest, GuestKind,
	GuestKinds, Happened, hold, isCold, isUpset, Knocks, letOut, passKnocks, readKnocks, shutIn, Signs, skipKnocks
} from "./knocks";
import {advanceStory, createStory, getDay, Story} from "./progress";
import {findMistakes, Scenario} from "./scenario";
import {getSurvival} from "./survival";
import {findWordMistakes, getFeed, getNoteDays, getNotePosts, getNotices, getWords} from "./words";

const scenario = getSurvival();
const words = getWords();
const {knock, incubation} = scenario.outbreak;
const Step = 1 / 96;

interface Run {
	story: Story;
	knocks: Knocks;
	happened: (Happened & {day: number})[];
}

/** Plays from the start to `until`; `answer` is asked about whoever stands at the door */
function play(
	until: number, seed: number, answer: (guest: Guest, day: number, knocks: Knocks) => void = (): void => {}, isHome: (day: number) => boolean = (): boolean => true,
	from: Run = null, own: Scenario = scenario
): Run {
	const run = from ?? {story: createStory(own, seed), knocks: createKnocks(), happened: []};

	for (let day = getDay(run.story) + Step; day <= until + 1e-9; day += Step) {
		advanceStory(own, run.story, day);
		run.happened.push(...passKnocks(own, run.story, 'suburb', run.knocks, isHome(day)).map(one => ({...one, day})));
		const waiting = getWaiting(run.knocks);

		if (waiting) {
			answer(waiting, getDay(run.story), run.knocks);
		}
	}

	return run;
}

const kindOf = (seed: number, guest: Guest): GuestKind => getPerson(scenario, seed, guest.id).kind;
const seeds = Array.from({length: 40}, (_, i) => i + 1);

/** A seed whose first guest is of this kind */
const seedWith = (kind: GuestKind, fits: (seed: number) => boolean = (): boolean => true): number => (
	Array.from({length: 4000}, (_, i) => i + 1).find(seed => getPerson(scenario, seed, 'firstKnocks 0').kind === kind && fits(seed))
);

/** Only the first one is answered, the others go away again */
const onlyFirst = (choice: 'sentAway' | 'livesHere' | 'shutIn') => (guest: Guest, day: number): void => {
	if (guest.id === 'firstKnocks 0') {
		choose(guest, choice, day);
	}
};

const first = ({knocks}: Run): Guest => knocks.guests.find(({id}) => id === 'firstKnocks 0');

describe('who comes', () => {
	test('one a day from the evening of day 2 on, then about three a day, at hours of their own', () => {
		const days = seeds.map(seed => play(5.6, seed).knocks.guests.map(({came}) => came));
		const starts = days.map(([came]) => came);

		starts.forEach(came => expect(came).toBeGreaterThanOrEqual(2.6));
		expect(Math.max(...starts)).toBeLessThanOrEqual(2.6 + knock.spread + 2 * Step);
		expect(new Set(starts.map(came => came.toFixed(2))).size).toBeGreaterThan(15);

		const count = (from: number, to: number): number => days.flat().filter(came => came >= from && came < to).length / seeds.length;
		expect(count(0, 3.7)).toBeGreaterThan(1);
		expect(count(0, 3.7)).toBeLessThan(2.1);
		expect(count(4, 5)).toBeCloseTo(3, 0);
	});

	test('the same seed gives the same people, signs and hours; another seed others', () => {
		const tell = (seed: number): string => {
			const {knocks} = play(5, seed, (guest, day) => choose(guest, 'shutIn', day));
			return JSON.stringify([knocks, knocks.guests.map(({id}) => getPerson(scenario, seed, id))]);
		};

		expect(tell(7)).toBe(tell(7));
		expect(tell(7)).not.toBe(tell(8));
	});

	test('it does not matter whether one looks every moment or sleeps through half a day', () => {
		const slow = play(3.4, 5).knocks.guests.map(({id, came}) => [id, came.toFixed(1)]);
		const story = createStory(scenario, 5);
		const knocks = createKnocks();

		for (const day of [2.7, 3.4]) {
			advanceStory(scenario, story, day);
			passKnocks(scenario, story, 'suburb', knocks, false);
		}

		expect(knocks.guests.map(({id}) => id)).toEqual(slow.map(([id]) => id));
	});

	test('nobody comes before a day that was asked for, only after it', () => {
		const story = createStory(scenario, 3);
		advanceStory(scenario, story, 4.4);
		const knocks = skipKnocks(scenario, story, 'suburb');

		expect(passKnocks(scenario, story, 'suburb', knocks, true)).toEqual([]);
		const run = play(5, 3, undefined, undefined, {story, knocks, happened: []});
		expect(run.knocks.guests.length).toBeGreaterThan(0);
		run.knocks.guests.forEach(({came}) => expect(came).toBeGreaterThan(4.4));
	});

	test('the four kinds come as often as the settings say', () => {
		const people = Array.from({length: 4000}, (_, i) => getPerson(scenario, i, 'moreKnocks 1'));

		for (const kind of GuestKinds) {
			expect(people.filter(one => one.kind === kind).length / people.length).toBeCloseTo(knock.kinds[kind], 1);
		}

		for (const {kind, turnsIn} of people) {
			expect(turnsIn === null).toBe(kind !== 'bitten');

			if (turnsIn !== null) {
				expect(turnsIn).toBeGreaterThanOrEqual(incubation.least);
				expect(turnsIn).toBeLessThanOrEqual(incubation.most);
			}
		}
	});
});

test('no sign settles it: each one is seen in all four kinds, and each kind may show nothing at all', () => {
	const people = Array.from({length: 6000}, (_, i) => getPerson(scenario, i, 'firstKnocks 0'));

	for (const sign of Signs) {
		const kinds = new Set(people.filter(one => one.signs.includes(sign)).map(({kind}) => kind));
		expect([sign, [...kinds].sort()]).toEqual([sign, [...GuestKinds].sort()]);
	}

	for (const kind of GuestKinds) {
		expect(people.some(one => one.kind === kind && one.signs.length === 0)).toBe(true);
	}

	// nor does what is to be seen on the arms
	const arms = (cover: string, hurt: string): GuestKind[] => people.map((one, i) => ({one, hurt: getArms(one, i, 'firstKnocks 0')}))
		.filter(({hurt: {cover: over, kind}}) => over === cover && (kind === hurt || cover === 'sleeves')).map(({one}) => one.kind);
	expect(new Set(arms('open', 'cut')).size).toBe(4);
	expect(new Set(arms('sleeves', '')).size).toBe(4);
	expect(arms('open', 'bite')).toEqual([]);

	// all four signs together still are no proof
	const all = people.filter(({signs}) => signs.length === Signs.length);
	expect(all.some(({kind}) => kind !== 'bitten')).toBe(true);
	// but they are worth looking at
	const bitten = (count: number): number => {
		const some = people.filter(({signs}) => signs.length === count);
		return some.filter(({kind}) => kind === 'bitten').length / some.length;
	};
	expect(bitten(3)).toBeGreaterThan(bitten(0) + 0.3);
});

describe('at the door', () => {
	test('one who gets no answer waits for some hours, and goes away', () => {
		const run = play(3.6, 2);
		const guest = first(run);

		expect(guest.state).toBe('left');
		expect((guest.since - guest.came) * 24).toBeCloseTo(knock.waitHours, 0);
		expect(run.happened.map(({news}) => news).slice(0, 2)).toEqual(['knocks', 'left']);
	});

	test('while one talks to them they stay', () => {
		const run = play(3.6, 2, (guest, day) => day < 3.4 && hold(guest, Step * 720, 720));
		expect(first(run).since).toBeGreaterThan(3.4);
	});

	test('nobody at home: nothing is heard, but the neighbours tell of it on the phone', () => {
		const run = play(3.6, 2, undefined, () => false);
		expect(first(run).state).toBe('missed');

		const posts = {...words, posts: [...words.posts, ...getNotePosts(words, run.knocks.notes, () => '阿明')]};
		const begun = {...run.story.areas.suburb.begun, ...getNoteDays(run.knocks.notes)};
		expect(getNotices(posts, begun).some(({key, text}) => key.startsWith('knock missed') && text.includes('敲你家的門'))).toBe(true);
		expect(getFeed(posts, begun).some(({id}) => id.startsWith('knock missed'))).toBe(true);
	});
});

describe('let in', () => {
	test('one who was bitten turns in the house at the hour that was settled, and the others there run off', () => {
		const seed = seedWith('bitten');
		const run = play(getDue(scenario, seed, scenario.events.find(({id}) => id === 'firstKnocks'), 2.61, 0) + 0.1, seed, onlyFirst('livesHere'));
		const friend: Guest = {id: 'friend', state: 'livesHere', came: 2.6, since: 2.6, asked: 0};
		run.knocks.guests.push(friend);

		const {turnsIn} = getPerson(scenario, seed, 'firstKnocks 0');
		play(first(run).came + turnsIn / 24 - 2 * Step, seed, undefined, undefined, run);
		expect(first(run).state).toBe('livesHere');
		play(first(run).came + turnsIn / 24 + 2 * Step, seed, undefined, undefined, run);
		expect(first(run).state).toBe('turned');
		expect(first(run).isShut).toBe(false);
		expect(friend.state).toBe('fled');
		expect(run.knocks.notes.some(({post}) => post === 'fled')).toBe(true);
	});

	test('one who is well helps in the morning: brings something, or knows where there is some', () => {
		const news = seeds.flatMap(i => {
			const seed = seedWith('fine', s => s > i * 60);
			return play(5, seed, onlyFirst('livesHere')).happened.filter(({guest}) => guest.id === 'firstKnocks 0');
		});
		const helps = news.filter(one => one.news === 'fetched' || one.news === 'tip');

		expect(helps.length).toBeGreaterThan(seeds.length);
		helps.forEach(({day}) => expect(day % 1).toBeGreaterThan(0.1));
		expect(new Set(helps.map(one => `${one.news} ${one.goods}`)).size).toBe(3);

		const stash = createStash();
		bring(stash, helps.find(({goods}) => goods === 'meals'), scenario);
		expect(stash.meals).toBe(knock.fetch);
	});

	test('one who is ill or cut has to rest a day longer', () => {
		const firstHelp = (kind: GuestKind): number => {
			const run = play(5.5, seedWith(kind), onlyFirst('livesHere'));
			return run.happened.find(({news, guest}) => ['fetched', 'tip'].includes(news) && guest.id === 'firstKnocks 0').day - first(run).came;
		};

		expect(firstHelp('fine') * 24).toBeGreaterThanOrEqual(knock.restHours.fine);
		expect(firstHelp('cold') * 24).toBeGreaterThanOrEqual(knock.restHours.cold);
		expect(firstHelp('cut') * 24).toBeGreaterThanOrEqual(knock.restHours.cut);
	});

	test('one more to feed: what is put away goes down that much faster', () => {
		const left = (members: number): number => {
			const [stash, table] = [{...createStash(), meals: 12}, {owed: 0}];

			for (let second = 0; second < 2 * 720; second++) {
				feedFamily(table, stash, members, 1, 720);
			}

			return stash.meals;
		};
		const run = play(3.5, seedWith('fine'), (guest, day) => choose(guest, 'livesHere', day));

		expect(countLodgers(run.knocks)).toBeGreaterThan(0);
		expect(left(0)).toBe(12);
		expect(12 - left(2)).toBe(2 * (12 - left(1)));
		expect(12 - left(1)).toBeGreaterThanOrEqual(2);
		expect(isHungry({owed: 1}, createStash())).toBe(true);
	});
});

describe('shut in', () => {
	test('one who was bitten turns behind the door and stays there until it is opened; nobody runs off', () => {
		const seed = seedWith('bitten');
		const run = play(4, seed, onlyFirst('shutIn'));
		const guest = first(run);

		expect(guest.state).toBe('turned');
		expect(guest.isShut).toBe(true);
		expect(run.happened.some(({news}) => news === 'fled')).toBe(false);
		// the hours on the door go on
		expect(getShutHours(guest, 4)).toBeCloseTo((4 - guest.came) * 24, 0);

		letOut(guest, 4);
		expect(guest.isShut).toBe(false);
		expect(guest.state).toBe('turned');
	});

	test('the mean time in there is no proof: some turn later, and never after the most', () => {
		const hours = Array.from({length: 2000}, (_, i) => getPerson(scenario, i, 'x').turnsIn).filter(h => h !== null);
		expect(hours.filter(h => h > incubation.mean).length / hours.length).toBeGreaterThan(0.25);
		expect(Math.max(...hours)).toBeLessThanOrEqual(incubation.most);
	});

	test('one who is well takes it badly after too many hours, helps a day later for it, and helps all the same', () => {
		const seed = seedWith('fine');
		const run = play(2.6 + knock.spread + 0.1, seed, onlyFirst('shutIn'));
		const guest = first(run);

		expect(isUpset(scenario, guest, guest.since + (knock.patienceHours - 1) / 24)).toBe(false);
		const opened = guest.since + (knock.patienceHours + 1) / 24;
		play(opened, seed, undefined, undefined, run);
		letOut(guest, getDay(run.story));
		expect(guest.state).toBe('livesHere');
		expect(isUpset(scenario, guest, opened)).toBe(true);

		play(5.6, seed, undefined, undefined, run);
		const help = run.happened.find(({news, guest: {id}}) => ['fetched', 'tip'].includes(news) && id === guest.id);
		expect((help.day - guest.came) * 24).toBeGreaterThan(24);

		// back in there the hours are added up
		shutIn(guest, 5.6);
		expect(getShutHours(guest, 5.7)).toBeGreaterThan(knock.patienceHours);
	});
});

describe('sent away', () => {
	const fate = (kind: GuestKind): Set<string> => new Set(seeds.slice(0, 15).map(i => {
		const seed = seedWith(kind, s => s > i * 40);
		const {knocks} = play(4, seed, onlyFirst('sentAway'));

		return knocks.notes.find(({guest}) => guest === 'firstKnocks 0').post;
	}));

	test('one hears what became of them, and it is not always the same', () => {
		expect([...fate('bitten')]).toEqual(['turnedOutside']);
		expect([...fate('fine')].sort()).toEqual(['bittenOutside', 'takenIn']);
		const run = play(4, seedWith('fine'), onlyFirst('sentAway'));
		const heard = ({knocks}: Run): number => knocks.notes.find(({guest}) => guest === 'firstKnocks 0').day;
		expect((heard(run) - first(run).since) * 24).toBeCloseTo(knock.fateHours, 0);

		// one who takes longer to turn than that is not told of before
		const slow = seedWith('bitten', seed => getPerson(scenario, seed, 'firstKnocks 0').turnsIn > knock.fateHours + 2);
		const late = play(4, slow, onlyFirst('sentAway'));
		expect((heard(late) - first(late).came) * 24).toBeGreaterThanOrEqual(getPerson(scenario, slow, 'firstKnocks 0').turnsIn);
	});

	test('the neighbours hold it against the player when there was nothing wrong with them, more of them each time', () => {
		const cold = (count: number): number => Array.from({length: 500}, (_, i) => isCold(scenario, count, `n${i}`)).filter(Boolean).length;

		expect(countSentAway(scenario, seedWith('fine'), play(4, seedWith('fine'), onlyFirst('sentAway')).knocks)).toBe(1);
		expect(countSentAway(scenario, seedWith('bitten'), play(4, seedWith('bitten'), onlyFirst('sentAway')).knocks)).toBe(0);
		expect(cold(0)).toBe(0);
		expect(cold(1) / 500).toBeCloseTo(knock.coldShare, 1);
		expect(cold(2)).toBeGreaterThan(cold(1));
	});
});

test('kept and read again it goes on the same, and nonsense is left out', () => {
	const answer = (guest: Guest, day: number): void => choose(guest, (['shutIn', 'livesHere', 'sentAway'] as const)[Math.floor(day * 10) % 3], day);
	const whole = play(5.5, 11, answer);
	const half = play(4, 11, answer);
	const again = {...half, knocks: readKnocks(JSON.parse(JSON.stringify(half.knocks)))};

	expect(again.knocks).toEqual(half.knocks);
	expect(play(5.5, 11, answer, undefined, again).knocks).toEqual(whole.knocks);
	const {knocks, story} = half;
	const kept = readGame(writeGame({
		survivor: createSurvivor(), stash: createStash(), arms: {}, homeArms: {}, taken: {}, home: {x: 1, z: 2}, story: 900, savedAt: 5,
		survival: {progress: story, read: [], knocks}
	}));
	expect(kept.survival.knocks).toEqual(knocks);
	// kept before there were any: nobody has come
	expect(readGame(writeGame({...kept, survival: {progress: story, read: []}})).survival.knocks).toBeUndefined();
	expect(readKnocks(undefined)).toEqual(createKnocks());
	expect(readKnocks({guests: [{id: 'x', state: 'flies', came: 1, since: 1, asked: 0}, {id: 'y'}], done: {a: 'b'}, notes: [3]})).toEqual(createKnocks());
});

test('one number changes how many come and how many are bitten, and a wrong one is caught', () => {
	const change = (edit: (copy: Scenario) => void): Scenario => {
		const copy: Scenario = JSON.parse(JSON.stringify(scenario));
		edit(copy);

		return copy;
	};
	const often = change(copy => copy.events.find(({id}) => id === 'moreKnocks').perDay = 6);
	expect(play(5, 4, undefined, undefined, null, often).knocks.guests.length).toBeGreaterThan(play(5, 4).knocks.guests.length + 1);

	const none = change(copy => copy.outbreak.knock.kinds = {bitten: 0, cut: 0.2, cold: 0.2, fine: 0.6});
	expect(Array.from({length: 300}, (_, i) => getPerson(none, i, 'x').kind)).not.toContain('bitten');

	const mistakes = (edit: (copy: any) => void): string[] => {
		const {outbreak, stages, events} = change(edit);
		return findMistakes(outbreak, stages, events);
	};
	expect(findKnockMistakes(knock)).toEqual([]);
	expect(mistakes(copy => copy.outbreak.knock.kinds.bitten = 0.5)).toHaveLength(1);
	expect(mistakes(copy => copy.outbreak.knock.signs.cough.bitten = 1)).toHaveLength(1);
	expect(mistakes(copy => copy.outbreak.knock.signs.cough.fine = 0)).toHaveLength(1);
	expect(mistakes(copy => copy.outbreak.knock.waitHours = '2')).toHaveLength(1);
	expect(mistakes(copy => copy.outbreak.knock.patience = 2)).toHaveLength(1);
	expect(mistakes(copy => delete copy.outbreak.knock.restHours.cut)).toHaveLength(1);
	expect(mistakes(copy => copy.events.find(({id}: {id: string}) => id === 'moreKnocks').perDay = -1)).toHaveLength(1);
	expect(mistakes(copy => delete copy.outbreak.knock).length).toBeGreaterThan(5);
});

test('the words for it are all there, and one that is missing is found', () => {
	const broken = (edit: (copy: any) => void): string[] => {
		const copy = JSON.parse(JSON.stringify(words));
		edit(copy);

		return findWordMistakes(copy, scenario);
	};

	expect(findWordMistakes(words, scenario)).toEqual([]);
	expect(broken(copy => copy.knock.stories[0].asks[1].slip = '')).toHaveLength(1);
	expect(broken(copy => copy.knock.seen.sweat = [])).toHaveLength(1);
	expect(broken(copy => delete copy.knock.posts.takenIn)).toHaveLength(1);
	expect(broken(copy => copy.knock.neighbour.hurt = ['一句'])).toHaveLength(1);
});
