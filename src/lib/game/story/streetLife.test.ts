import {CarKinds} from "../cars";
import {Footprint, isOverlapping} from "../footprint";
import {soundBanks, soundFiles, STORY} from "../../../street/sounds";
import {createAmbience} from "../ambience";
import {createLane, getFootprint, Lane, RoadLine} from "../traffic";
import {goRound} from "./jam";
import {getDue, getPassDays, movePass, PassEnds, PassKind, PassKinds, placePass, planPass} from "./passes";
import {advanceStory, createStory, getLightShare, getStage, Story} from "./progress";
import {buildRoadblock, LeastGap, planRoadblock, readRoadblock} from "./roadblock";
import {getHeapSize, getHeapSpots, getPiles} from "./rubbish";
import {findStreet, findStreets, getHalf, placeOn, StreetPath} from "./streetPath";
import {getSurvival} from "./survival";
import {getTheft, planTheft, TheftTimes} from "./theft";
import {findTownMistakes, TownNumbers} from "./town";
import {getWords} from "./words";

const scenario = getSurvival();
const {town} = scenario.outbreak;
const light = getLightShare(scenario);
const at = (day: number): Story => {
	const story = createStory(scenario, 7);
	advanceStory(scenario, story, day);

	return story;
};
const begunAt = (day: number): Record<string, number> => at(day).areas.suburb.begun;
const road = (points: [number, number][], half: number = 3.5, more: Partial<RoadLine> = {}): RoadLine => ({points, half, oneway: false, rank: 1, ...more});
const long = road([[0, 0], [400, 0]]);
const street = (half: number = 3.5): StreetPath => findStreet([road([[0, 0], [400, 0]], half)], 200, 10, 1, 40, 150);

/** Everybody of a kind who came on a day, looked at step by step as the game does */
function count(kind: PassKind, day: number, seed: number = 7, numbers: TownNumbers = town): number {
	const story = at(day);
	let all = 0;

	for (let from = day; from < day + 1 - 1e-9; from += 0.01) {
		advanceStory(scenario, story, from + 0.01);
		all += getDue(numbers, story.areas.suburb.begun, getStage(scenario, story).id, seed, from, from + 0.01, light).filter(one => one === kind).length;
	}

	return all;
}

describe('those who come by', () => {
	test('first more of them, then none at all', () => {
		const ambulances = [0, 1, 2, 3, 4, 5].map(day => count('ambulance', day));
		const riders = [0, 1, 2, 3, 4, 5].map(day => count('delivery', day));
		const trucks = [0, 1, 2, 3, 4, 5].map(day => count('garbage', day));

		expect(ambulances[1]).toBeGreaterThan(ambulances[0]);
		expect(ambulances[2]).toBeGreaterThan(ambulances[1]);
		expect(ambulances.slice(4)).toEqual([0, 0]);
		expect(riders[1]).toBeGreaterThan(riders[0]);
		expect(riders.slice(3)).toEqual([0, 0, 0]);
		expect(trucks).toEqual([2, 2, 2, trucks[3], 0, 0]);
		expect(trucks[3]).toBeLessThan(2);
	});

	test('after the day it stops nobody of that kind is due, whatever the numbers say', () => {
		const many = Object.fromEntries(scenario.stages.map(({id}) => [id, 40]));
		const numbers = {...town, garbage: {...town.garbage, perDay: 6}, delivery: many, ambulance: many};
		const begun = begunAt(6);

		for (const kind of PassKinds) {
			for (let date = 0; date < 6; date++) {
				getPassDays(numbers, begun, 'lawless', 7, date, light, kind).forEach(day => expect(day).toBeLessThan(begun[PassEnds[kind]]));
			}
		}
	});

	test('the same hours for the same seed, others for another, the garbage truck only by day, and one number is how many', () => {
		const days = (seed: number, kind: PassKind, numbers = town): number[] => getPassDays(numbers, {ambulances: 1}, 'rush', seed, 2, light, kind);

		expect(days(7, 'ambulance')).toEqual(days(7, 'ambulance'));
		expect(days(8, 'ambulance')).not.toEqual(days(7, 'ambulance'));
		expect(days(7, 'garbage').every(day => day % 1 < light)).toBe(true);
		expect(days(7, 'ambulance', {...town, ambulance: {...town.ambulance, rush: 5}})).toHaveLength(5);
	});

	test('a night slept through brings nobody twice, and each one comes once however the frames fall', () => {
		const due = (step: number): number => {
			let all = 0;

			for (let i = 0; i < Math.round(1 / step); i++) {
				all += getDue(town, {ambulances: 1}, 'rush', 7, 2 + i * step, 2 + (i + 1) * step, light).filter(kind => kind === 'ambulance').length;
			}

			return all;
		};

		expect(due(0.001)).toBe(town.ambulance.rush);
	});

	test('one drives through from end to end on its side, round what stands there, and waits for somebody in the road', () => {
		const block: Footprint = {...placeOn(street(), 200, 1.75), length: 4.6, width: 1.8};

		for (const kind of PassKinds) {
			const pass = planPass(kind, street(), [block], 0.9, 45, 250);
			let waited = false;
			let seconds = 0;
			// stands in its way for a while
			const person = {...placePass({...pass, run: 120}), length: 0.8, width: 0.8};

			while (movePass(pass, town, 0.05, seconds < 90 ? [block, person] : [block], () => true)) {
				seconds += 0.05;
				waited = waited || pass.held > 2;
				const own = getFootprint(pass.vehicle, placePass(pass));
				expect(isOverlapping(own, block, 1)).toBe(false);
				expect(seconds > 90 || !isOverlapping(own, person, 1)).toBe(true);
				expect(seconds).toBeLessThan(600);
			}

			expect(waited).toBe(true);
			expect(pass.run).toBeGreaterThan(300);
		}
	});

	test('never out of thin air before the player, and nobody where there is no way through', () => {
		const pass = planPass('ambulance', street(), [], 0.2, 45, 250);
		const from = placePass(pass);
		expect(Math.hypot(from.x - 200, from.z - 10)).toBeGreaterThan(45);
		const wall = [-2, 0, 2].map(aside => ({...placeOn(street(), 150, aside), length: 4.6, width: 1.8}));
		expect(planPass('ambulance', street(), wall, 0.2, 45, 250)).toBeNull();
		expect(planPass('ambulance', findStreet([road([[0, 0], [60, 0]])], 30, 5, 1, 40, 150), [], 0.2, 45, 250)).toBeNull();
	});
});

test('a street goes on over its crossings, straight ahead, and has the width of each road', () => {
	const roads = [road([[0, 0], [60, 0]]), road([[60, 0], [130, 10], [200, 12]], 2.5), road([[60, 0], [60, 80]]), road([[0, 0], [-90, -5]]), road([[200, 12], [300, 12]], 3, {isBridge: true})];
	const path = findStreet(roads, 30, 4, 1, 40, 150);

	expect(path.points).toEqual([[-90, -5], [0, 0], [60, 0], [130, 10], [200, 12]]);
	expect([getHalf(path, 100), getHalf(path, 200)]).toEqual([3.5, 2.5]);
	expect(path.at).toBeCloseTo(Math.hypot(90, 5) + 30);
	expect(path.away).toBeCloseTo(4);
	expect(findStreet(roads, 30, 90, 1, 20, 150)).toBeNull();
	// and the one that crosses is another street
	expect(findStreets(roads, 30, 4, 1, 40, 150).map(({points}) => points[points.length - 1])).toEqual([[200, 12], [60, 80]]);
	// the right of who goes north is east
	const right = placeOn(path, path.at, 2);
	expect([right.x, right.z].map(Math.round)).toEqual([30, 2]);
});

describe('the bags', () => {
	const lane: Lane = createLane(long, 1);

	test('always in the same places beside the road, none before the truck stays away, and never less', () => {
		const spots = getHeapSpots(lane, town, 7, 1);
		expect(spots).toEqual(getHeapSpots(lane, town, 7, 1));
		expect(spots).toHaveLength(Math.floor(400 / town.rubbish.every));
		spots.forEach(({z}) => expect(Math.abs(z)).toBeGreaterThan(3.5));
		expect(getHeapSpots(lane, town, 8, 1)).not.toEqual(spots);

		for (const {draw} of spots) {
			let before = 0;

			for (let day = 0; day <= 6; day += 0.1) {
				const size = getHeapSize(town, begunAt(day), day, draw);
				expect(size).toBeGreaterThanOrEqual(before);
				expect(size === 0).toBe(begunAt(day).garbageStops === undefined);
				before = size;
			}

			expect(before).toBeGreaterThan(1);
		}
	});

	test('one number makes them grow faster, and what lies there stays where it is', () => {
		const more = {...town, rubbish: {...town.rubbish, perDay: town.rubbish.perDay * 2}};
		const begun = begunAt(5);
		expect(getHeapSize(more, begun, 4.2, 0.5)).toBeGreaterThan(getHeapSize(town, begun, 4.2, 0.5));
		const [spot] = getHeapSpots(lane, town, 7, 1);
		const [few, many] = [getPiles(spot, 1.4, 1), getPiles(spot, 2.8, 1)];
		few.forEach((pile, i) => {
			expect(many[i]).toMatchObject({x: pile.x, z: pile.z, heading: pile.heading});
			expect(many[i].size).toBeGreaterThanOrEqual(pile.size);
		});
	});
});

describe('the roadblock', () => {
	test.each([2.3, 2.9, 3.5, 5, 7])('half a road of %s m: a car and somebody on foot get through, both ways', half => {
		for (const isForward of [true, false]) {
			const path = street(half);
			const block = buildRoadblock(path, 120, isForward);
			expect(block.gapWidth).toBeGreaterThanOrEqual(LeastGap - 1e-9);
			const sign = isForward ? 1 : -1;
			expect(Math.abs(block.gap.z)).toBeLessThan(half);

			for (let run = -20; run <= 20; run += 0.5) {
				const {x, heading} = placeOn(path, 120 + run * sign);
				const car = {x, z: block.gap.z, heading, length: 4.7, width: 1.9};
				expect(block.barriers.some(one => isOverlapping(car, one, 1))).toBe(false);
				// the guards stand beside the way through, not in it
				expect(block.guards.every(guard => !isOverlapping(car, {...guard, length: 0.5, width: 0.5}, 1))).toBe(true);
			}

			let walker = {x: 100, z: block.gap.z};

			for (let i = 0; i < 400; i++) {
				walker = goRound(block.barriers, walker, {x: walker.x + 0.1, z: walker.z}, 0.3, 1, (x, z) => ({x, z}));
			}

			expect(walker.x).toBeGreaterThan(138);
			// and through the barrier itself nobody
			const [{x, z}] = block.barriers;
			let stopped = {x: x - 6, z};

			for (let i = 0; i < 100; i++) {
				stopped = goRound(block.barriers, stopped, {x: stopped.x + 0.1, z: stopped.z}, 0.3, 1, (px, pz) => ({x: px, z: pz}));
			}

			expect(stopped.x).toBeLessThan(x);
		}
	});

	test('one place, on the side of the shop where home is, wherever home is moved to', () => {
		const shop = {x: 200, z: 12};
		const north = planRoadblock([long], shop, {x: 900, z: 50}, 1, town);
		const south = planRoadblock([long], shop, {x: -700, z: 50}, 1, town);
		expect(north).toEqual(planRoadblock([long], shop, {x: 900, z: 50}, 1, town));
		expect(north.gap.x).toBeCloseTo(200 + town.roadblock.fromShop);
		expect(south.gap.x).toBeCloseTo(200 - town.roadblock.fromShop);
		expect(planRoadblock([long], shop, {x: 900, z: 50}, 1, {...town, roadblock: {fromShop: 50}}).gap.x).toBeCloseTo(250);
		// an alley is no place for it
		expect(planRoadblock([road([[0, 0], [400, 0]], 1.9)], shop, {x: 900, z: 50}, 1, town)).toBeNull();
		expect(planRoadblock([], shop, {x: 900, z: 50}, 1, town)).toBeNull();
	});

	test('kept and read again it is the same one, and nonsense is none', () => {
		const block = buildRoadblock(street(), 120, true);
		expect(readRoadblock(JSON.parse(JSON.stringify(block)))).toEqual(block);
		expect([undefined, null, 3, {}, {...block, barriers: [{x: 'a'}]}, {...block, gap: null}].map(readRoadblock)).toEqual([null, null, null, null, null, null]);
	});
});

describe('a car is taken', () => {
	const scene = planTheft(street(), [], 0.3, () => true);

	test('the car comes from far off towards the player, and stops near enough to see who does what', () => {
		const far = ({x, z}: {x: number; z: number}): number => Math.hypot(x - 200, z - 10);
		const [first, stood] = [getTheft(scene, 0).car, getTheft(scene, TheftTimes.stops).car];
		expect(far(first)).toBeGreaterThan(42);
		expect(far(stood)).toBeLessThan(22);
		// its front to the player
		expect(Math.sin(stood.heading) * (200 - stood.x)).toBeGreaterThan(0);
		// too far from the road there is nothing to be seen of it
		expect(planTheft(findStreet([road([[0, 0], [400, 0]])], 200, 30, 1, 40, 150), [], 0.3, () => true)).toBeNull();
	});

	test('it stops, they pull the driver out, get in and drive off; the driver is left behind', () => {
		const who = (t: number): string[] => getTheft(scene, t).people.map(({id}) => id).sort();
		const stood = getTheft(scene, TheftTimes.stops).car;
		expect(who(1)).toEqual([]);
		expect(who(8)).toEqual(['helper', 'thief']);
		expect(who(13)).toEqual(['driver', 'helper', 'thief']);
		expect(who(20)).toEqual(['driver']);
		expect(getTheft(scene, 14).car).toEqual(stood);
		const gone = getTheft(scene, 20).car;
		expect(Math.hypot(gone.x - stood.x, gone.z - stood.z)).toBeGreaterThan(25);
		expect(getTheft(scene, 50).car).toBeNull();
		expect(getTheft(scene, TheftTimes.over).isOver).toBe(true);
	});

	test('nobody is pushed into the cars that stand in line on the other side', () => {
		for (let t = 0; t < TheftTimes.goes; t += 0.1) {
			const {people} = getTheft(scene, t);
			const {car} = getTheft(scene, TheftTimes.stops);
			const line = {...placeOn(street(), 200 - (scene.isForward ? 1 : -1) * 12, scene.isForward ? -1.75 : 1.75), length: 40, width: 1.8};
			expect(isOverlapping(getFootprint(scene.vehicle, car), line, 1)).toBe(false);
			people.forEach(({id, x, z}) => expect([id, t, isOverlapping({x, z, heading: 0, length: 0.3, width: 0.3}, line, 1)]).toEqual([id, t, false]));
		}
	});

	test('nobody jumps, and nobody stands in the car', () => {
		let before = new Map<string, {x: number; z: number}>();

		for (let t = 0; t < TheftTimes.over; t += 0.1) {
			const {car, people} = getTheft(scene, t);

			for (const {id, x, z} of people) {
				const last = before.get(id);
				expect(last ? Math.hypot(x - last.x, z - last.z) : 0).toBeLessThan(0.75);

				// the last moment is that of getting in
				if (car && !(id !== 'driver' && t > TheftTimes.inside - 1.3)) {
					expect([id, t, isOverlapping({x, z, heading: 0, length: 0.3, width: 0.3}, getFootprint(scene.vehicle, car), 1)]).toEqual([id, t, false]);
				}
			}

			before = new Map(people.map(one => [one.id, one]));
		}
	});

	test('not where the way is blocked, and not out of sight', () => {
		const wall = [-1.75, 1.75].map(aside => ({...placeOn(street(), 190, aside), length: 4.6, width: 1.8}));
		expect(planTheft(street(), wall, 0.3, () => true)).toBeNull();
		expect(planTheft(street(), [], 0.3, () => false)).toBeNull();
	});
});

test('the other games neither load nor hear any of it', () => {
	const usual = soundBanks(soundFiles()) as Record<string, unknown>;
	const story = soundBanks(soundFiles(), true) as Record<string, unknown>;
	expect(STORY.filter(name => name in usual)).toEqual([]);
	expect(Object.keys(story).filter(name => !(name in usual)).sort()).toEqual([...STORY].sort());
	const [all, dogs, none] = [createAmbience(() => 0.5), createAmbience(() => 0.5, {sounds: ['dog_bark'], gap: [4, 6]}), createAmbience(() => 0.5, {sounds: [], gap: [4, 6]})];
	const heard = (next: ReturnType<typeof createAmbience>): string[] => Array.from({length: 2000}, () => next(0.1, false)).filter(Boolean);
	expect(new Set(heard(dogs))).toEqual(new Set(['dog_bark']));
	expect(heard(dogs).length).toBeGreaterThan(20);
	expect(heard(none)).toEqual([]);
	expect(heard(all).length).toBeGreaterThan(3);
});

test('a mistake in those numbers is found', () => {
	const stages = scenario.stages.map(({id}) => id);
	const broken = (change: (copy: any) => void): number => {
		const copy = JSON.parse(JSON.stringify(town));
		change(copy);

		return findTownMistakes(copy, stages).length;
	};

	expect(broken(() => undefined)).toBe(0);
	expect(broken(copy => copy.ambulance.rush = -1)).toBe(1);
	expect(broken(copy => copy.ambulance.rushh = 3)).toBe(1);
	expect(broken(copy => delete copy.delivery.calm)).toBe(1);
	expect(broken(copy => copy.rubbish.perDay = '1')).toBe(1);
	expect(broken(copy => copy.garbage.perday = 1)).toBe(1);
	expect(broken(copy => copy.roadblock.fromShop = 5)).toBe(1);
	expect(broken(copy => copy.looters.share = 2)).toBe(1);
	expect(CarKinds.filter(({body}) => ['truck_garbage', 'ambulance', 'sedan_body', 'suv_family'].includes(body))).toHaveLength(4);
});

test('what the phone says and what goes on in the street are on the same days', () => {
	const begun = begunAt(6);
	const posts = (getWords().posts).filter(({event}) => event);
	const dayOf = (id: string): number => begun[posts.find(post => post.id === id).event];

	// the truck comes until it is written that it does not, and so do the riders
	expect(getPassDays({...town, garbage: {...town.garbage, perDay: 6}}, begun, 'rush', 7, Math.floor(dayOf('garbage')), light, 'garbage').every(day => day < dayOf('garbage'))).toBe(true);
	expect(getHeapSize(town, begun, dayOf('garbage') + 0.01, 0.5)).toBeGreaterThan(0);
	expect(begun.deliveryStops).toBe(dayOf('delivery'));
	expect(begun.carTheft).toBe(dayOf('theft'));
	// no phone any more by then: it has to be seen
	expect(begun.onlyDogs).toBeGreaterThan(begun.noSignal);
	expect(posts.some(({event}) => event === 'roadblocks') || begun.roadblocks >= begun.noSignal).toBe(true);
});
