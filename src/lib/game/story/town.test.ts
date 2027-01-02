import {getShopKind, ShopKindName, ShopKinds} from "../shopKinds";
import {createLane, Lane, RoadLine} from "../traffic";
import {isOverlapping} from "../footprint";
import {getFootprint} from "../traffic";
import {goRound, planJam, pushOutOf} from "./jam";
import {advanceStory, createStory, Story} from "./progress";
import {findMistakes} from "./scenario";
import {getSurvival} from "./survival";
import {getStoryTuning} from "./clock";
import {
	drinkWater, findTownMistakes, getReceived, getShopDays, getShopFace, getShopLook, getThirst, hasPower, hasWater, isStillAbout, ShopFaces, TownNumbers
} from "./town";
import {getFeed, getNotices, getWords} from "./words";

const scenario = getSurvival();
const {town} = scenario.outbreak;
const stages = scenario.stages.map(({id}) => id);
const at = (day: number, other = scenario): Story => {
	const story = createStory(other, 7);
	advanceStory(other, story, day);

	return story;
};
const begunAt = (day: number): Record<string, number> => at(day).areas.suburb.begun;
const shops = Array.from({length: 300}, (_, id) => id);
const faces = (day: number, kind: ShopKindName, numbers: TownNumbers = town, seed: number = 7): string[] => {
	// once for all of them: the story takes some milliseconds to come this far
	const begun = begunAt(day);

	return shops.map(id => getShopFace(numbers, begun, day, seed, id, kind));
};
const countOf = (list: string[], face: string): number => list.filter(one => one === face).length;

test('a shop only gets worse, and is the same one each time for the same seed', () => {
	for (const kind of ['breakfast', 'supermarket', 'convenience', 'retail'] as ShopKindName[]) {
		let before = faces(0, kind);
		expect(countOf(before, 'open')).toBe(shops.length);

		for (let day = 0.25; day <= 6; day += 0.25) {
			const now = faces(day, kind);
			now.forEach((face, i) => expect(ShopFaces.indexOf(face as never)).toBeGreaterThanOrEqual(ShopFaces.indexOf(before[i] as never)));
			expect(faces(day, kind)).toEqual(now);
			before = now;
		}
	}

	expect(faces(5, 'breakfast', town, 8)).not.toEqual(faces(5, 'breakfast'));
});

test('breakfast is served until the rush; the supermarket sells on until nobody keeps order; what has no shutter stays', () => {
	expect(countOf(faces(2.4, 'breakfast'), 'open')).toBe(shops.length);
	expect(countOf(faces(3.5, 'breakfast'), 'closed')).toBe(shops.length);
	expect(countOf(faces(3.5, 'supermarket'), 'open')).toBe(shops.length);
	expect(countOf(faces(4.2, 'supermarket'), 'open')).toBe(0);
	expect(countOf(faces(4.9, 'breakfast'), 'pried')).toBeGreaterThan(shops.length * 0.5);
	expect(countOf(faces(4.9, 'breakfast'), 'burnt')).toBe(0);
	expect(countOf(faces(5.9, 'breakfast'), 'burnt')).toBeGreaterThan(shops.length * 0.2);
	expect(countOf(faces(5.9, 'policeStation'), 'open')).toBe(shops.length);
	expect(getShopKind({shop: 'pharmacy', amenity: 'pharmacy'})).toBe('retail');
});

test('one number of the file says how many burn, and when: a day later in events.json is a day later in the street', () => {
	expect(countOf(faces(5.9, 'breakfast', {...town, shops: {...town.shops, burnt: 0}}), 'burnt')).toBe(0);
	const later = {...scenario, events: scenario.events.map(event => event.id === 'burntShops' ? {...event, when: {after: ['shopsPried', 1.6] as [string, number]}} : event)};
	const first = (begun: Record<string, number>): number => Math.min(...shops.map(id => getShopDays(town, begun, 7, id, 'breakfast').burnt));

	expect(first(at(6, later).areas.suburb.begun) - first(begunAt(6))).toBeCloseTo(0.4, 1);
});

test('the shelves are seen to empty, the looted store is the old one, and a fire keeps the shop it was', () => {
	expect([1, 0.5, 0].map(left => getShopLook('supermarket', 'open', left).model)).toEqual(['supermarket', 'supermarketLow', 'supermarketEmpty']);
	expect([1, 0.5, 0].map(left => getShopLook('storeFrontPlum', 'open', left).model)).toEqual(['conveniencePlum', 'conveniencePlumLow', 'conveniencePlumEmpty']);
	expect(getShopLook('storeFrontBrick', 'pried', 0)).toEqual({model: 'storeFrontBrick', cover: null, isBurnt: false});
	expect(getShopLook('breakfastShop', 'open', 0)).toEqual({model: 'breakfastShop', cover: null, isBurnt: false});
	expect(getShopLook('breakfastShop', 'closed', 0).cover).toBe('shut');
	expect(getShopLook('breakfastShop', 'burnt', 0)).toEqual({model: 'breakfastShop', cover: 'pried', isBurnt: true});
	Object.values(ShopKinds).flatMap(({models}) => models).forEach(model => expect(getShopLook(model, 'pried', 1).cover === 'shut').toBe(false));
});

test('the power goes two days after the radio said so; then the light in the hand is the strong one', () => {
	const begun = begunAt(6);
	expect(begun.blackout - begun.outageNotice).toBeCloseTo(2, 1);
	expect([begun.blackout - 0.05, begun.blackout + 0.05].map(day => hasPower(begunAt(day)))).toEqual([true, false]);
	expect(getStoryTuning(scenario).light.flashlightPower).toBe(6);
	expect(getStoryTuning(scenario, false).light).toBeUndefined();
});

test('nobody is thirsty while the taps run; then it takes the days of the file, and water brings it back', () => {
	const begun = begunAt(6);
	const before = begunAt(begun.waterStops - 0.05);
	expect(hasWater(before)).toBe(true);
	expect(getThirst(town, 0.3, before, 500, 720)).toBe(1);
	expect(getThirst(town, 1, begun, 720 * town.thirst.days / 2, 720)).toBeCloseTo(0.5);
	expect(getThirst(town, 1, begun, 720 * town.thirst.days * 2, 720)).toBe(0);

	const [bag, home] = [{water: 1}, {water: 1}];
	expect(drinkWater(town, 1, bag, home)).toBeNull();
	expect(drinkWater(town, 0.2, bag, home)).toBeCloseTo(0.2 + town.thirst.drink);
	expect([bag.water, home.water]).toEqual([0, 1]);
	expect(drinkWater(town, 0.2, bag, null)).toBeNull();
	drinkWater(town, 0.2, bag, home);
	expect([bag.water, home.water]).toEqual([0, 0]);
	expect(drinkWater(town, 0.2, bag, home)).toBeNull();
});

test('without a signal nothing new comes on the phone, and what was there stays', () => {
	const words = getWords();
	const {noSignal} = begunAt(6);
	const last = getFeed(words, getReceived(begunAt(noSignal - 0.01))).map(({id}) => id);

	for (const day of [noSignal + 0.05, 5, 5.9]) {
		expect(getFeed(words, getReceived(begunAt(day))).map(({id}) => id)).toEqual(last);
		expect(getNotices(words, getReceived(begunAt(day))).every(notice => notice.day < noSignal)).toBe(true);
	}

	expect(getReceived(begunAt(3))).toEqual(begunAt(3));
	// what nobody can read is heard
	for (const {id, by} of scenario.events.filter(({id: event}) => begunAt(6)[event] >= noSignal && words.posts.some(post => post.event === event))) {
		throw new Error(`${by} ${id}: a post that never comes`);
	}
});

test('less and less traffic, and who is gone stays away', () => {
	const draws = shops.map(i => (i + 0.5) / shops.length);
	const counts = stages.map(stage => draws.filter(draw => isStillAbout(town, stage, draw)).length);

	expect(counts[0] / shops.length).toBeCloseTo(town.traffic.calm, 2);
	expect(counts[0]).toBeGreaterThan(0);
	expect(counts[counts.length - 1]).toBe(0);
	expect([...counts].sort((a, b) => b - a)).toEqual(counts);
});

const road = (half: number, points: [number, number][] = [[0, 0], [200, 0]]): Lane => {
	const line: RoadLine = {points, half, oneway: false, rank: 1 as unknown as RoadLine['rank']};

	return createLane(line, 1);
};
const all: TownNumbers = {...town, jam: {...town.jam, roads: 1}};

test('those who flee stand on one side, all the same way, never in each other, with room to get past', () => {
	const lane = road(3.5);
	const jam = planJam([lane], all, 7, {x: 100, z: 0}, 1, 12);
	const feet = jam.map(({vehicle, ...pose}) => getFootprint(vehicle, pose));

	expect(jam).toHaveLength(12);
	expect(planJam([lane], all, 7, {x: 100, z: 0}, 1, 12)).toEqual(jam);
	expect(new Set(jam.map(({vehicle}) => vehicle.forward)).size).toBe(1);
	feet.forEach((a, i) => feet.slice(i + 1).forEach(b => expect(isOverlapping(a, b, 1)).toBe(false)));
	// the other half of the road is free for the player's car
	const sides = feet.map(({z}) => Math.sign(z));
	expect(new Set(sides).size).toBe(1);
	feet.forEach(({z}) => expect(Math.abs(z)).toBeGreaterThan(0.8));
	// a way through for somebody on foot
	const gaps = feet.map(({x, length}) => [x - length / 2, x + length / 2]).sort((a, b) => a[0] - b[0]).map(([from], i, list) => i ? from - list[i - 1][1] : 9);
	expect(Math.max(...gaps.slice(1))).toBeGreaterThan(5);
	expect(planJam([road(2)], all, 7, {x: 100, z: 0}, 1, 12)).toEqual([]);
	expect(planJam([lane], {...town, jam: {...town.jam, roads: 0}}, 7, {x: 100, z: 0}, 1, 12)).toEqual([]);
});

test('nobody stands in one of those cars, and who walks against one comes round it', () => {
	const car = {x: 10, z: 5, heading: 0.4, length: 4.5, width: 1.8};

	for (let i = 0; i < 60; i++) {
		const from = {x: 10 + Math.cos(i) * (i % 4), z: 5 + Math.sin(i) * (i % 4)};
		const {x, z} = pushOutOf([car], from.x, from.z, 0.3, 1);
		const again = pushOutOf([car], x, z, 0.29, 1);
		expect(Math.hypot(again.x - x, again.z - z)).toBeLessThan(1e-6);
	}

	expect(pushOutOf([car], 30, 5, 0.3, 1)).toEqual({x: 30, z: 5});
	expect(pushOutOf([], 10, 5, 0.3, 1)).toEqual({x: 10, z: 5});
});

test('a mistake in the numbers of the town is found', () => {
	const broken = (change: (copy: any) => void): number => {
		const copy = JSON.parse(JSON.stringify(town));
		change(copy);

		return findTownMistakes(copy, stages).length;
	};

	expect(broken(() => undefined)).toBe(0);
	expect(broken(copy => copy.shops.burnt = 2)).toBe(1);
	expect(broken(copy => copy.thirst.dayz = 1)).toBe(1);
	expect(broken(copy => copy.traffic.lawless = 1)).toBe(1);
	expect(broken(copy => delete copy.jam.most)).toBe(1);
	expect(findMistakes({...scenario.outbreak, town: undefined}, scenario.stages, scenario.events).length).toBeGreaterThan(5);
});

describe('somebody on foot and the cars that stand there', () => {
	const car = {x: 0, z: 0, heading: 0, length: 4.6, width: 1.8};
	const open = (x: number, z: number): {x: number; z: number} => ({x, z});
	const walk = (cars: typeof car[], from: {x: number; z: number}, dx: number, dz: number, push = open): {x: number; z: number} => {
		let at = from;

		for (let i = 0; i < 400; i++) {
			at = goRound(cars, at, push(at.x + dx * 0.05, at.z + dz * 0.05), 0.3, 1, push);
		}

		return at;
	};

	test('nobody walks through one, and beside it there is a way', () => {
		const ahead = walk([car], {x: 0, z: -6}, 0, 1);
		expect(ahead.z).toBeLessThan(-2.5);
		expect(walk([car], {x: 1.3, z: -6}, 0, 1).z).toBeGreaterThan(6);
		// slantwise one slides along it
		expect(walk([car], {x: 0.5, z: -6}, 0.5, 1).z).toBeGreaterThan(6);
	});

	test('through the gap between two in a line, not through one without room', () => {
		const line = (gap: number): typeof car[] => [car, {...car, z: car.length + gap}];
		const from = (gap: number): {x: number; z: number} => ({x: -4, z: (car.length + gap) / 2});
		expect(walk(line(2), from(2), 1, 0).x).toBeGreaterThan(4);
		expect(walk(line(0.4), from(0.4), 1, 0).x).toBeLessThan(0);
	});

	test('between a car and a wall one never ends up in either, and can go back', () => {
		// a wall at x = 1.3: 0.4 m from the side of the car
		const push = (x: number, z: number): {x: number; z: number} => ({x: Math.min(x, 1.3 - 0.3), z});
		const at = walk([car], {x: 1, z: -6}, 0, 1, push);
		expect(at.z).toBeLessThan(-2.5);
		expect(walk([car], at, 0, -1, push).z).toBeLessThan(-10);
	});

	test('whoever it is put down on gets out again', () => {
		const at = walk([car], {x: 0.2, z: 0}, 1, 0);
		expect(at.x).toBeGreaterThan(5);
	});
});
