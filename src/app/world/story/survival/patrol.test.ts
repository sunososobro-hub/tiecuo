import {getFootprint} from "~/lib/game/traffic";
import {createOwnCar} from "~/lib/game/traffic";
import {findAtHouse, getHouseFrame, getParking, placeAtHouse} from "~/lib/game/story/house";
import type {PatrolKept} from "~/lib/game/story/patrol";
import {advanceStory, createStory, getDay, getLightShare, isDark, Story} from "~/lib/game/story/progress";
import {getSurvival} from "~/lib/game/story/survival";
import {getWords} from "~/lib/game/story/words";
import Patrol, {PatrolNow} from "./Patrol";

// The neighbourhood watch in the yard: the days and the answers by themselves are in lib/game/story/patrol.test.ts

const scenario = getSurvival();
const frame = getHouseFrame(scenario.outbreak.home);
const {scale} = frame;
const {patrol: words} = getWords();
const car = getFootprint(createOwnCar(3), getParking(scenario.outbreak.home));

interface World {
	patrol: Patrol;
	story: Story;
	said: string[];
	saves: number;
	now: PatrolNow;
	run(seconds: number, each?: () => void): void;
}

function build(day: number, {kept = {}, seed = 3, isInView = (): boolean => false}: {kept?: PatrolKept; seed?: number; isInView?: () => boolean} = {}): World {
	const story = createStory(scenario, seed);
	advanceStory(scenario, story, day);
	let time = day;
	const world = {story, said: [], saves: 0} as World;
	world.patrol = new Patrol(scenario, 'suburb', words, {
		lookOf: id => id.length % 5, nameOf: id => `誰 ${id}`, isInView, save: (): void => void world.saves++,
		say: (text): void => void world.said.push(text), report: (text): void => void world.said.push(text)
	}, kept);
	world.now = {...placeAtHouse(frame, 2, 1), scale, seconds: 0.05, isOnFoot: true, isFree: true, stash: {meals: 5, water: 3, medicine: 0}, blocks: [car]};
	world.run = (seconds, each = (): void => undefined): void => {
		for (let t = 0; t < seconds; t += 0.05) {
			time += 0.05 / 720;
			advanceStory(scenario, story, time);
			world.patrol.update(world.now, story);
			each();
		}
	};

	return world;
}

const placeOf = ({x, z}: {x: number; z: number}): {out: number; right: number} => findAtHouse(frame, {x, z});

test('they come along the road, stand in the yard clear of the car, of each other and of the door, and carry water in when asked to', () => {
	const world = build(3.1);
	const {patrol, now} = world;
	let farthest = 0;

	world.run(0.1);
	expect(patrol.people).toHaveLength(scenario.outbreak.patrol.people);
	patrol.people.forEach(one => farthest = Math.max(farthest, placeOf(one).out, Math.abs(placeOf(one).right)));
	expect(farthest).toBeGreaterThan(35);
	expect(patrol.people.filter(({hasBags}) => hasBags).length).toBe(scenario.outbreak.patrol.people - 1);
	expect(patrol.describe(now, world.story)).toBeNull();

	const inCar = ({x, z}: {x: number; z: number}): boolean => {
		const [dx, dz] = [(x - car.x) / scale, (z - car.z) / scale];
		const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];

		return Math.abs(dx * sin + dz * cos) < car.length / 2 && Math.abs(dx * cos - dz * sin) < car.width / 2;
	};
	world.run(50, () => patrol.people.forEach(one => expect(inCar(one)).toBe(false)));
	expect(patrol.people.every(({walking}) => !walking)).toBe(true);
	expect(world.said).toEqual([words.help.comes, words.help.hello]);

	patrol.people.forEach((one, i) => {
		// before the front, out of the arcade, and not on the road
		expect(placeOf(one).out).toBeGreaterThan(1.1);
		expect(placeOf(one).out).toBeLessThan(scenario.outbreak.home.drive - 4);
		patrol.people.slice(i + 1).forEach(other => expect(Math.hypot(one.x - other.x, one.z - other.z)).toBeGreaterThan(0.9 * scale));
	});

	// one need not open the door for it
	expect(patrol.describe({...now, ...placeAtHouse(frame, -3.6, -1.15)}, world.story)).not.toBeNull();
	expect(patrol.describe({...now, ...placeAtHouse(frame, -8, -1.15)}, world.story)).toBeNull();
	const view = patrol.describe(now, world.story);
	expect(view.buttons.map(({title}) => title)).toEqual([words.help.accept[0], words.help.decline[0]]);
	view.buttons[0].run();
	expect(now.stash.water).toBe(3 + scenario.outbreak.patrol.water);
	expect(patrol.kept.help.answer).toBe('helped');
	expect(world.saves).toBe(1);
	expect(patrol.describe(now, world.story)).toBeNull();

	// put down at the house, and then they go
	world.run(8);
	expect(patrol.people.some(({hasBags}) => hasBags)).toBe(false);
	world.run(70);
	expect(patrol.people).toEqual([]);
	expect(now.stash.water).toBe(3 + scenario.outbreak.patrol.water);
	world.run(60);
	expect(patrol.people).toEqual([]);
});

test('they ask how much there is, take nothing of it, and what is said stays noted', () => {
	const answer = (index: number): PatrolKept['ledger'] => {
		const world = build(4.3, {kept: {help: {day: 3.1, answer: 'declined'}}});
		world.run(50);
		const view = world.patrol.describe(world.now, world.story);
		expect(view.buttons).toHaveLength(3);
		view.buttons[index].run();
		world.run(80);
		expect(world.now.stash).toEqual({meals: 5, water: 3, medicine: 0});

		return world.patrol.kept.ledger;
	};

	expect(answer(0)).toMatchObject({answer: 'honest', had: {meals: 5, water: 3}, said: {meals: 5, water: 3}});
	expect(answer(1)).toMatchObject({answer: 'less', said: {meals: 2, water: 1}});
	expect(answer(2)).toMatchObject({answer: 'silent', said: null});
});

test('the same seed brings the same people, each time they come', () => {
	const looks = [3, 3, 4].map(seed => {
		const world = build(3.1, {seed});
		world.run(0.1);

		return world.patrol.people.map(({id}) => id);
	});

	expect(looks[1]).toEqual(looks[0]);
	expect(looks[2]).not.toEqual(looks[0]);
});

test('nobody talks to them: they go after a while, and do not come again for the same', () => {
	const world = build(3.1);
	world.run(50);
	world.run(scenario.outbreak.patrol.waitHours / 24 * 720 + 1);
	expect(world.patrol.kept.help.answer).toBe('ignored');
	expect(world.said).toContain(words.nobody);
	world.run(100);
	expect(world.patrol.people).toEqual([]);
});

test('they are gone by dark, however late they came', () => {
	const light = getLightShare(scenario);
	const world = build(5 + light * 0.84, {kept: {help: {day: 3.1, answer: 'helped'}}});
	world.run(3);
	expect(world.patrol.people).toHaveLength(3);
	world.run(light * 0.16 * 720 + 60);
	expect(isDark(scenario, getDay(world.story))).toBe(true);
	expect(world.patrol.people).toEqual([]);
	expect(world.patrol.kept.ledger.answer).toBe('ignored');
});

test('when one of the dead comes near they go, and try again later; whoever drives off is not followed', () => {
	const world = build(3.1);
	world.run(20);
	world.now.isFree = false;
	world.run(60);
	expect(world.patrol.people).toEqual([]);
	expect(world.patrol.kept).toEqual({});
	world.now.isFree = true;
	world.run(20);
	expect(world.patrol.people).toHaveLength(3);

	Object.assign(world.now, placeAtHouse(frame, 120));
	world.run(1);
	expect(world.patrol.people).toEqual([]);
	expect(world.patrol.kept).toEqual({});
});

test('from the side where the player would see them come out of nothing nobody comes when the other one is free', () => {
	const sides = [true, false].map(isFirst => {
		let asked = 0;
		const world = build(3.1, {isInView: () => isFirst && asked++ === 0});
		world.run(0.1);

		return Math.sign(placeOf(world.patrol.people[0]).right);
	});

	expect(sides[0]).toBe(-sides[1]);
});
