import {getFootprint, createLane, Lane, RoadLine, Shown} from "~/lib/game/traffic";
import {isOverlapping} from "~/lib/game/footprint";
import {advanceStory, createStory, getLightShare, getStage, isDark} from "~/lib/game/story/progress";
import {getSurvival} from "~/lib/game/story/survival";
import {getWords} from "~/lib/game/story/words";
import type {StoreFront} from "../../../systems/StoreSystem";
import Looters from "./Looters";
import StreetLife, {StreetLifeNow, StreetLifePlace} from "./StreetLife";

// A straight road with one shop beside it, and the street life of the story on it: the rules by themselves are in lib/game/story

const scenario = getSurvival();
const {town} = scenario.outbreak;
const words = getWords();
const road = (points: [number, number][], half: number = 3.5): RoadLine => ({points, half, oneway: false, rank: 1});
const shop: StoreFront = {kind: 'breakfast', id: 5, x: 250, z: 10, rotation: Math.PI, half: 4, door: 1.5, edge: 3, scale: 1};

interface World {
	sounds: string[];
	said: string[];
	seen: string[];
	around: string[] | null;
	x: number;
	z: number;
	day: number;
	speed: number | null;
}

interface Built {
	life: StreetLife;
	world: World;
	getNow(seconds: number): StreetLifeNow;
	/** Goes on for so many seconds, in steps of a frame; the clock of the story with it */
	run(seconds: number, each?: () => void): void;
}

function build(day: number, {roadblock = null, view = (): boolean => true, isPhone = false}: {
	roadblock?: StreetLife['roadblock']; view?: () => boolean; isPhone?: boolean;
} = {}): Built {
	const lanes: Lane[] = [createLane(road([[0, 0], [500, 0]]), 1)];
	const story = createStory(scenario, 7);
	advanceStory(scenario, story, day);
	const world: World = {sounds: [], said: [], seen: [], around: undefined, x: 230, z: 5, day, speed: null};
	const place: StreetLifePlace = {
		getLanes: () => lanes, getRoads: () => lanes.map(one => one.road), getFronts: () => [shop], isFree: (x, z) => Math.abs(z) > 3.5, isInView: view,
		lookOf: id => id.length % 5, playAt: (name): void => void world.sounds.push(name), getTraffic: (): Shown[] => [],
		setAround: (sounds): void => void (world.around = sounds)
	};
	const life = new StreetLife(place, town, words.town, roadblock);
	const getNow = (seconds: number): StreetLifeNow => ({
		x: world.x, z: world.z, scale: 1, seconds, isPhone, speed: world.speed, day: world.day, light: getLightShare(scenario), isDark: isDark(scenario, world.day),
		stage: getStage(scenario, story).id, begun: story.areas.suburb.begun, seed: 7, isLastNight: story.areas.suburb.begun.silence !== undefined,
		standing: [], shop: {x: shop.x, z: shop.z}, home: {x: -900, z: 40}, isPried: () => story.areas.suburb.begun.shopsPried !== undefined,
		hasSeen: key => world.seen.includes(key), see: (key): void => void world.seen.push(key), say: (text): void => void world.said.push(text)
	});

	return {
		life, world, getNow,
		run(seconds: number, each: () => void = (): void => undefined): void {
			for (let t = 0; t < seconds; t += 0.05) {
				world.day += 0.05 / 720;
				advanceStory(scenario, story, world.day);
				life.update(getNow(0.05));
				each();
			}
		}
	};
}

test('on the second day the garbage truck and ambulances come by with their sounds, and no bags lie there', () => {
	const {life, world, run} = build(1.62);
	const kinds = new Set<number>();
	run(200, () => life.driven.forEach(({vehicle}) => vehicle.type === 'car' && kinds.add(vehicle.kind)));
	expect(kinds.size).toBeGreaterThan(0);
	expect(world.sounds).toContain('ambulance_siren');
	expect(life.props.filter(({model}) => model === 'trash_bags')).toEqual([]);
	expect(life.blocks).toEqual([]);
	expect(world.around).toBeNull();
});

test('on the fourth day nobody of them comes, the bags lie there, fewer are drawn on a phone; later dogs, then nothing', () => {
	const {life, world, run, getNow} = build(4.1);
	run(300, () => expect(life.driven).toEqual([]));
	const count = (one: StreetLife): number => one.props.filter(({model}) => model === 'trash_bags').length;
	expect(count(life)).toBeGreaterThan(3);
	expect(count(life)).toBeLessThanOrEqual(town.rubbish.most);
	expect(world.sounds).not.toContain('ambulance_siren');
	const phone = build(4.1, {isPhone: true});
	phone.run(2);
	expect(count(phone.life)).toBeLessThanOrEqual(town.rubbish.phoneMost);
	const late = build(5.4);
	late.run(1);
	expect(late.world.around).toEqual(['dog_bark']);
	const end = build(5.8);
	end.run(1);
	expect(end.world.around).toEqual([]);
	expect(getNow(1).stage).toBe('lawless');
});

test('bags do not come out of nothing before the player: not while the last truck is there, and then when they look away (W7)', () => {
	const stopped = ((): number => {
		const story = createStory(scenario, 7);

		for (let day = 2; ; day += 0.01) {
			advanceStory(scenario, story, day);

			if (story.areas.suburb.begun.garbageStops !== undefined) {
				return story.areas.suburb.begun.garbageStops;
			}
		}
	})();
	let isSeen = true;
	const {life, run} = build(stopped - 0.01, {view: () => isSeen});
	// right there: farther down the road nobody sees them come
	const count = (): number => life.props.filter(({model, x}) => model === 'trash_bags' && Math.abs(x - 230) < 70).length;

	run(30);
	expect(count()).toBe(0);
	// the truck has gone long ago, and they still look there
	run(300);
	expect(count()).toBe(0);
	isSeen = false;
	run(2);
	const lie = count();
	expect(lie).toBeGreaterThan(3);
	isSeen = true;
	run(5);
	expect(count()).toBeGreaterThanOrEqual(lie);

	// whoever only gets there then sees them at once, also right in front
	const later = build(stopped + 0.05);
	later.run(2);
	expect(later.life.props.filter(({model, x}) => model === 'trash_bags' && Math.abs(x - 230) < 70).length).toBeGreaterThan(3);

	const truck = build(stopped + 0.05);
	(truck.life as any).passes = [{kind: 'garbage', ...(truck.life as any).passes[0]}];
	(truck.life as any).keepHeaps(truck.getNow(1));
	expect((truck.life as any).heaps).toEqual([]);
});

describe('the roadblock', () => {
	test('is put there unseen, asks two things, lets one go and does not ask again on that day', () => {
		let isSeen = true;
		const {life, world, run, getNow} = build(4.1, {view: () => isSeen});
		// too near to see it come out of nothing
		world.x = 185;
		run(3);
		expect(life.blocks).toEqual([]);
		isSeen = false;
		run(2);
		expect(life.blocks.length).toBeGreaterThan(0);
		// on the side of the shop where home is
		expect(life.roadblock.gap.x).toBeCloseTo(shop.x - town.roadblock.fromShop, 0);
		expect(life.people.map(({id}) => id)).toEqual(['guard 0', 'guard 1']);
		expect(life.describe(getNow(0))).toBeNull();

		Object.assign(world, {x: life.roadblock.gap.x + 3, z: life.roadblock.gap.z});
		const first = life.describe(getNow(0));
		expect(first.lead).toContain(words.town.roadblock.asks[0].ask);
		first.buttons[0].run();
		const second = life.describe(getNow(0));
		expect(second.lead).toContain(words.town.roadblock.asks[1].ask);
		second.buttons[1].run();
		expect(life.describe(getNow(0))).toBeNull();
		expect(world.said).toEqual([words.town.roadblock.pass]);
		// back again on the same day: a word, no question
		world.x += 60;
		expect(life.describe(getNow(0))).toBeNull();
		world.x -= 60;
		expect(life.describe(getNow(0))).toBeNull();
		expect(world.said).toEqual([words.town.roadblock.pass, words.town.roadblock.known]);
		// in a fast car nobody is asked, and in the dark nobody stands there
		world.seen.length = 0;
		world.speed = 9;
		expect(life.describe(getNow(0))).toBeNull();
		world.day = 4.8;
		run(1);
		expect(life.people.filter(({id}) => id.startsWith('guard'))).toEqual([]);
		expect(life.blocks.length).toBeGreaterThan(0);
	});

	test('from the save it is where it was, whatever shop is the nearest now', () => {
		const first = build(4.1);
		first.run(2);
		const kept = JSON.parse(JSON.stringify(first.life.roadblock));
		const again = build(4.1, {roadblock: {...kept, gap: {...kept.gap}}});
		again.run(2);
		expect(again.life.roadblock).toEqual(kept);
	});
});

test('a car is taken once, in the light, and it is told', () => {
	const {life, world, run} = build(3.1);
	let most = 0;
	run(70, () => most = Math.max(most, life.people.filter(({id}) => id.startsWith('theft')).length));
	expect(most).toBe(3);
	expect(world.seen).toEqual(['scene carTheft']);
	expect(world.said).toEqual([words.town.theft.seen[1], words.town.theft.driver[1]]);
	run(40);
	expect(life.people.filter(({id}) => id.startsWith('theft'))).toEqual([]);
	expect(world.said).toHaveLength(2);
	const before = build(2.5);
	before.run(20);
	expect(before.world.seen).toEqual([]);
});

describe('those who carry things out of a pried shop', () => {
	const make = (view: boolean = true): {looters: Looters; run: (seconds: number, x: number, night?: number | null, each?: () => void) => void} => {
		const looters = new Looters({getFronts: () => [shop], isFree: (x, z) => z < 9 && z > 3, isInView: () => view, lookOf: () => 1}, {...town.looters, share: 1});

		return {looters, run: (seconds, x, night = 4, each = (): void => undefined): void => {
			for (let t = 0; t < seconds; t += 0.05) {
				looters.update(x, 6, 1, 0.05, 7, night, () => true);
				each();
			}
		}};
	};

	test('go out with full hands and come back empty, never in each other\'s place for long', () => {
		const {looters, run} = make();
		const seen = new Set<string>();
		run(90, 285, 4, () => looters.people.forEach(({id, hasBags}) => seen.add(`${id.slice(-1)} ${hasBags}`)));
		expect([...seen].sort()).toEqual(['0 false', '0 true', '1 false', '1 true']);
	});

	test('see the player, stop, run, and do not come back in that night', () => {
		const {looters, run} = make(false);
		run(12, 285);
		const [one] = looters.people;
		run(0.5, one.x + 6);
		expect(looters.people.every(({walking}) => !walking)).toBe(true);
		run(20, one.x + 6);
		expect(looters.people).toEqual([]);
		run(60, 285);
		expect(looters.people).toEqual([]);
		run(30, 285, 5);
		expect(looters.people.length).toBeGreaterThan(0);
	});

	test('not by day, and only in so many nights', () => {
		const {looters, run} = make();
		run(20, 285, null);
		expect(looters.people).toEqual([]);
		const nights = (share: number): number => Array.from({length: 400}, (_, i) => i).filter(i => Looters.isNight({share, people: 2}, 7, i, 4)).length;
		expect([nights(0), nights(1)]).toEqual([0, 400]);
		expect(nights(0.5)).toBeGreaterThan(150);
	});
});

test('nothing that drives stands in the roadblock', () => {
	const {life, run} = build(4.1);
	run(2);
	life.blocks.forEach((a, i) => life.blocks.slice(i + 1).forEach(b => expect(isOverlapping(a, b, 1, -0.3)).toBe(false)));
	run(100, () => life.driven.forEach(({vehicle, ...at}) => expect(life.blocks.some(block => isOverlapping(getFootprint(vehicle, at), block, 1))).toBe(false)));
});
