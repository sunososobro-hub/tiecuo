import {createDead, Dead, DeadWorld, notices, updateDead} from "../dead";
import {createSurvivor} from "../hunger";
import {readGame, writeGame} from "../save";
import {createStash} from "../stash";
import {Tuning} from "../tuning";
import {findAtHouse, getHouseFrame, getWayIn, placeAtHouse} from "./house";
import {createKnocks, fleeHome, getPerson, Guest, Knocks, scareOff} from "./knocks";
import {advanceStory, createStory, getDay, isDark, Story} from "./progress";
import {findMistakes, Scenario} from "./scenario";
import {
	createStreet, fellStray, findDeadMistakes, getManner, getStepNoise, getWay, isDuskNear, isOfHorde, passStreet, readStreet, skipStreet, Stray, StreetKept,
	StillNoise, wearDoor
} from "./streetDead";
import {getSurvival} from "./survival";

const scenario = getSurvival();
const {dead: numbers} = scenario.outbreak;
const Step = 1 / 96;

const copy = (change: (own: any) => void): Scenario => {
	const own = JSON.parse(JSON.stringify({outbreak: scenario.outbreak, stages: scenario.stages, events: scenario.events}));
	change(own);
	return own;
};

interface Night {
	story: Story;
	kept: StreetKept;
	come: (Stray & {day: number})[];
}

/** Plays up to `until`; everybody who comes stays on their feet */
function play(until: number, seed: number, own: Scenario = scenario, knocks: Knocks = createKnocks(), from: Night = null): Night {
	const night = from ?? {story: createStory(own, seed), kept: createStreet(), come: []};

	for (let day = getDay(night.story) + Step; day <= until + 1e-9; day += Step) {
		advanceStory(own, night.story, day);
		night.come.push(...passStreet(own, night.story, 'suburb', knocks, night.kept).map(one => ({...one, day: getDay(night.story)})));
	}

	return night;
}

const seeds = Array.from({length: 30}, (_, i) => i + 1);

describe('who comes into the street', () => {
	test('before the fifth night one comes in each night from the second on, only in the dark, and the same ones for the same seed', () => {
		for (const seed of seeds) {
			const {come} = play(5.6, seed);

			expect(come.map(({day}) => Math.floor(day))).toEqual([2, 3, 4]);
			come.forEach(({day}) => expect(isDark(scenario, day)).toBe(true));
			expect(play(5.6, seed).come).toEqual(come);
			come.forEach(stray => expect(getWay(seed, stray)).toBe(getWay(seed, {id: stray.id})));
		}

		expect(play(5.6, 1).come[0].day).not.toBe(play(5.6, 2).come[0].day);
	});

	test('the number in the file is how many come in a night', () => {
		const three = copy(own => {
			own.events.find((event: any) => event.id === 'bittenStrays').perDay = 3;
		});

		expect(play(5.6, 3, three).come.map(({day}) => Math.floor(day))).toEqual([2, 2, 2, 3, 3, 3, 4, 4, 4]);

		const half = copy(own => {
			own.events.find((event: any) => event.id === 'bittenStrays').perDay = 0.5;
		});
		const counts = seeds.map(seed => play(5.6, seed, half).come.length);

		expect(Math.min(...counts)).toBeLessThan(2);
		expect(Math.max(...counts)).toBeGreaterThan(1);
	});

	test('the first is the one who was sent away and has turned, and never before they have', () => {
		const guestOf = (seed: number, state: Guest['state']): Guest => {
			const n = Array.from({length: 60}, (_, i) => i).find(i => getPerson(scenario, seed, `firstKnocks ${i}`).kind === 'bitten');

			return {id: `firstKnocks ${n}`, state, came: 2.6, since: 2.6, asked: 1};
		};
		let sameNight = 0;

		for (const seed of seeds) {
			const guest = guestOf(seed, 'sentAway');
			const turned = guest.came + getPerson(scenario, seed, guest.id).turnsIn / 24;
			const {come} = play(5.6, seed, scenario, {...createKnocks(), guests: [guest]});
			const his = come.find(one => one.guest === guest.id);

			expect(his.day).toBeGreaterThanOrEqual(turned - 1e-9);
			expect(come.filter(one => one.guest)).toHaveLength(1);
			expect(come).toHaveLength(3);

			if (his === come[0]) {
				sameNight++;
			}
		}

		// mostly the very first one: some of them need until the next day
		expect(sameNight).toBeGreaterThan(seeds.length * 0.6);

		// one who lives with the player, or had nothing, never walks out there
		const guest = guestOf(4, 'livesHere');
		expect(play(5.6, 4, scenario, {...createKnocks(), guests: [guest]}).come.some(one => one.guest)).toBe(false);
	});

	test('on the fifth night they come in lots, all of them from one side', () => {
		const {waves, everyHours} = numbers.horde;
		const {come} = play(6, 7);
		const horde = come.filter(isOfHorde);
		const days = [...new Set(horde.map(({day}) => day))];

		expect(horde).toHaveLength(waves.reduce((sum, count) => sum + count, 0));
		expect(days).toHaveLength(waves.length);
		days.slice(1).forEach((day, i) => expect(day - days[i]).toBeCloseTo(everyHours / 24, 1));
		days.forEach((day, i) => {
			expect(horde.filter(one => one.day === day)).toHaveLength(waves[i]);
			expect(Math.floor(day)).toBe(5);
			expect(isDark(scenario, day)).toBe(true);
		});
		expect(new Set(horde.map(one => getWay(7, one))).size).toBe(1);
		expect(getWay(7, horde[0])).not.toBe(getWay(8, horde[0]));
	});

	test('what was kept goes on where it was: nobody twice, nobody lost', () => {
		const whole = play(6, 5);
		const first = play(5.75, 5);
		const text = writeGame({
			survivor: createSurvivor(), stash: createStash(), arms: {}, homeArms: {}, taken: {}, home: {x: 1, z: 2}, story: 100, savedAt: 1,
			survival: {progress: first.story, read: [], street: {...first.kept, door: 0.4, isLampOn: false}}
		});
		const {progress, street} = readGame(text).survival;

		expect(street).toEqual({...first.kept, door: 0.4, isLampOn: false});
		const then = play(6, 5, scenario, createKnocks(), {story: progress, kept: street, come: []});
		expect([...first.come, ...then.come]).toEqual(whole.come);
		// a game from before this part has none
		expect(readStreet(undefined)).toEqual(createStreet());
		expect(readStreet({strays: [{id: 3}, {id: 'a', x: 'b'}], door: -1, isLampOn: 'yes'})).toEqual({...createStreet(), strays: [{id: 'a'}]});
	});

	test('another day asked for brings only what is still to come; one who is down stays down', () => {
		const story = createStory(scenario, 3);
		advanceStory(scenario, story, 5.9);
		const kept = skipStreet(scenario, story, 'suburb');

		expect(passStreet(scenario, story, 'suburb', createKnocks(), kept).filter(isOfHorde).length).toBeLessThanOrEqual(Math.max(...numbers.horde.waves));

		const known: Stray = {id: 'a', guest: 'firstKnocks 0'};
		const other: Stray = {id: 'b'};
		const both = {...createStreet(), strays: [known, other]};
		fellStray(both, known);
		fellStray(both, other);
		expect(both.strays).toEqual([{...known, isDown: true}]);
	});

	test('one is told before dark, once a day, and only since there is something out there', () => {
		const told: number[] = [];
		const story = createStory(scenario, 1);
		const kept = createStreet();

		for (let day = Step; day < 6; day += Step) {
			advanceStory(scenario, story, day);

			if (isDuskNear(scenario, story, kept)) {
				expect(isDark(scenario, getDay(story))).toBe(false);
				kept.warned = Math.floor(getDay(story));
				told.push(kept.warned);
			}
		}

		expect(told).toEqual([2, 3, 4, 5]);
	});
});

describe('by day and by night', () => {
	const [day, night] = [getManner(numbers, false), getManner(numbers, true)];
	const world = (isNight: boolean, more: Partial<DeadWorld> = {}): DeadWorld => ({
		scale: 1, prey: [], light: null, night: isNight, allows: () => true, manner: isNight ? night : day, ...more
	});
	const chase = (isNight: boolean, seconds: number, manner = isNight ? night : day): {went: number; fastest: number} => {
		const dead = createDead(0, 0, 0, 0, {runner: true});
		let fastest = 0;

		for (let t = 0; t < seconds - 1e-9; t += 0.05) {
			const before = dead.z;
			updateDead([dead], world(isNight, {manner, prey: [{x: 0, z: dead.z + 8, noise: 20, grabbable: true}]}), 0.05, () => 0.5);
			fastest = Math.max(fastest, (dead.z - before) / 0.05);
		}

		return {went: dead.z, fastest};
	};

	test('by day they walk slowly at whoever they see; in the dark they rush, get tired, and rush again', () => {
		expect(chase(false, 10).fastest).toBeCloseTo(numbers.day.walkKmh / 3.6, 2);
		const {seconds, restSeconds} = numbers.rush;
		const run = numbers.night.runKmh / 3.6;
		const walk = numbers.night.walkKmh / 3.6;

		expect(chase(true, seconds).fastest).toBeCloseTo(run, 2);
		expect(chase(true, seconds).went).toBeCloseTo(run * seconds, 0);
		expect(chase(true, seconds + restSeconds).went).toBeCloseTo(run * seconds + walk * restSeconds, 0);
		expect(chase(true, seconds + restSeconds + 1).went).toBeCloseTo(run * (seconds + 1) + walk * restSeconds, 0);
	});

	test('a player who runs gets away from the fastest of them', () => {
		// 6.5 m/s is RunSpeed of walkSpeed.ts; the paces differ by half of 0.28 when they run
		expect(numbers.night.runKmh / 3.6 * 1.14).toBeLessThan(6.5);
		expect(findDeadMistakes({...numbers, night: {...numbers.night, runKmh: 24}})[0]).toContain('night.runKmh');
	});

	test('the same steps are heard farther in the dark, running farther than walking, and creeping hardly at all', () => {
		const heard = (isNight: boolean, noise: number, distance: number): boolean => (
			notices(createDead(0, distance, 0, 0), {x: 0, z: 0, noise}, world(isNight))
		);
		const [still, creep, walk, run] = [getStepNoise(numbers.noise, 0, false), getStepNoise(numbers.noise, 1.5, true),
			getStepNoise(numbers.noise, 3.2, false), getStepNoise(numbers.noise, 6.5, false)];

		expect(still).toBe(StillNoise);
		expect(walk).toBe(Tuning.game.walkNoise);
		expect(creep).toBeLessThan(walk / 2);
		expect(run).toBeGreaterThan(walk * 2);

		// it looks the other way
		expect(heard(true, walk, 8)).toBe(true);
		expect(heard(false, walk, 8)).toBe(false);
		expect(heard(true, creep, 4)).toBe(false);
		expect(heard(true, run, 18)).toBe(true);
	});

	test('a noise or a lamp draws those within reach, and what calls by itself comes before what only others make of it', () => {
		const goalOf = (at: number, lures: DeadWorld['lures']): Dead['goal'] => {
			const dead = createDead(0, at, 0, 0);
			updateDead([dead], world(true, {lures}), 0.05, () => 0.5);

			return dead.goal;
		};
		const lamp = {x: 0, z: 0, reach: Tuning.game.lightReach, kind: 'call'} as const;
		const echo = {x: 5, z: 50, reach: 20, from: 3, kind: 'echo'} as const;

		expect(goalOf(55, [lamp])).toMatchObject({x: 0, z: 0, lure: 'call'});
		expect(goalOf(65, [lamp])).toBeNull();
		expect(goalOf(52, [echo])).toMatchObject({x: 5, lure: 'echo'});
		expect(goalOf(52, [echo, lamp])).toMatchObject({x: 0, lure: 'call'});
		expect(goalOf(50, [{...echo, from: 6}])).toBeNull();
	});

	test('with nothing to draw it one stands still in the shade, and comes back to it', () => {
		const dead: Dead = {...createDead(0, 0, 0, 0), haunt: {x: 6, z: 0, isStill: true}};

		for (let t = 0; t < 30; t += 0.1) {
			updateDead([dead], world(false), 0.1, () => 0.9);
		}

		expect(Math.hypot(dead.x - 6, dead.z)).toBeLessThan(0.6);
		const {x, z, heading} = dead;
		updateDead([dead], world(false), 0.1, () => 0.9);
		expect(dead).toMatchObject({x, z, heading, walking: false});
	});

	test('without a manner they are as they always were: the numbers of tuning.game, and no end to the running', () => {
		const dead = createDead(0, 0, 0, 0, {runner: true});

		for (let t = 0; t < 20 - 1e-9; t += 0.05) {
			updateDead([dead], {scale: 1, prey: [{x: 0, z: dead.z + 8, noise: 20, grabbable: true}], light: null, night: false, allows: () => true}, 0.05, () => 0.5);
		}

		expect(dead.z).toBeCloseTo(Tuning.game.runSpeed * 20, 0);
		expect(dead).not.toHaveProperty('rush');
		expect(dead).not.toHaveProperty('tired');
	});
});

describe('the front door', () => {
	const last = (count: number, helpers: number, own = numbers): number => {
		const kept = createStreet();
		let seconds = 0;

		while (!wearDoor(own, kept, count, helpers, 0.1)) {
			seconds += 0.1;
		}

		return seconds;
	};

	test('it holds as long as the file says, less against more of them, and longer with somebody who leans against it', () => {
		const {holdSeconds, atOnce, brace} = numbers.door;

		expect(last(1, 0)).toBeCloseTo(holdSeconds, 0);
		expect(last(2, 0)).toBeCloseTo(holdSeconds / 2, 0);
		// there is only room for so many
		expect(last(20, 0)).toBeCloseTo(holdSeconds / atOnce, 0);
		expect(last(1, 1)).toBeCloseTo(holdSeconds * (1 + brace), 0);
		expect(last(1, 0, {...numbers, door: {...numbers.door, holdSeconds: 10}})).toBeCloseTo(10, 0);
		expect(wearDoor(numbers, createStreet(), 0, 0, 1000)).toBe(false);
		expect(wearDoor(numbers, {...createStreet(), door: 0}, 3, 0, 1)).toBe(false);
	});

	test('from wherever one starts it gets to the front of the house, round its walls, and in when it is open', () => {
		const frame = getHouseFrame(scenario.outbreak.home);

		for (const [out, right] of [[-20, 0], [-20, -9], [-6, 5], [-6, -2.6], [-13, 1], [15, 12], [1, -3], [30, 0]]) {
			for (const isOpen of [false, true]) {
				let at = placeAtHouse(frame, out, right);

				for (let t = 0; t < 400; t++) {
					const to = getWayIn(frame, at, isOpen);
					const away = Math.hypot(to.x - at.x, to.z - at.z);
					const step = Math.min(away, 0.15 * frame.scale);

					at = {x: at.x + (to.x - at.x) / (away || 1) * step, z: at.z + (to.z - at.z) / (away || 1) * step};
					const here = findAtHouse(frame, at);

					if (here.out < -3.2) {
						// behind the front only through its door, or outside of the walls
						expect(Math.abs(here.right) > 2.5 || here.out < -12.2 || isOpen && Math.abs(here.right + 1.15) < 0.4).toBe(true);
					}

					if (isOpen && here.out < -3.9 && here.out > -11 && Math.abs(here.right) < 2) {
						break;
					}
				}

				const end = findAtHouse(frame, at);
				expect([out, right, isOpen, Math.abs(end.out - (isOpen ? -3.9 : -2.55)) < 0.3, Math.abs(end.right) < 2, end]).toEqual([out, right, isOpen, true, true, end]);
			}
		}
	});
});

test('who waits at the door runs when one of them comes; who lives there runs when they are in, and not who is shut in', () => {
	const of = (id: string, state: Guest['state']): Guest => ({id, state, came: 3, since: 3, asked: 1});
	const knocks: Knocks = {...createKnocks(), guests: [of('a', 'waits'), of('b', 'livesHere'), of('c', 'shutIn')]};

	scareOff(knocks.guests[1], 3.2);
	scareOff(knocks.guests[0], 3.2);
	expect(knocks.guests.map(({state}) => state)).toEqual(['left', 'livesHere', 'shutIn']);
	expect(fleeHome(knocks, 3.4).map(({id}) => id)).toEqual(['b']);
	expect(knocks.guests.map(({state}) => state)).toEqual(['left', 'fled', 'shutIn']);
	expect(knocks.notes).toEqual([{post: 'fled', guest: 'b', day: 3.4}]);
});

describe('mistakes in the file', () => {
	const mistakes = (change: (dead: any) => void): string[] => {
		const own = copy(({outbreak}) => change(outbreak.dead));

		return findMistakes(own.outbreak, own.stages, own.events);
	};

	test('a good file has none', () => expect(mistakes(() => {})).toEqual([]));

	test.each([
		['a run nobody gets away from', (dead: any): any => dead.night.runKmh = 30, 'night.runKmh'],
		['a number that is text', (dead: any): any => dead.door.holdSeconds = '45', 'door.holdSeconds'],
		['a number left out', (dead: any): any => delete dead.noise.run, 'noise.run'],
		['a name nobody knows', (dead: any): any => dead.day.runKhm = 3, '不認得「runKhm」'],
		['half a dead one', (dead: any): any => dead.horde.waves = [2.5], 'horde.waves'],
		['no lots at all', (dead: any): any => dead.horde.waves = [], 'horde.waves'],
		['too many for a phone', (dead: any): any => dead.horde.phoneMost = 50, 'horde.phoneMost'],
		['from nearer than farther', (dead: any): any => dead.comeFrom = {least: 60, most: 50}, 'least 不能比 most 大'],
		['no part at all', (dead: any): any => Object.keys(dead).forEach(key => delete dead[key]), 'dead.warnHours']
	])('%s', (_, change, text) => {
		expect(mistakes(change).join('\n')).toContain(text);
	});
});
