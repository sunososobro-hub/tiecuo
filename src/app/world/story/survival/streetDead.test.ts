import {moveShutter} from "~/app/world/interiors/shutters";
import {TornLift} from "./HomeScene";
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";
import {getHouseFrame, placeAtHouse} from "~/lib/game/story/house";
import {feedFamily} from "~/lib/game/family";
import {createSurvivor, passTime, Survivor} from "~/lib/game/hunger";
import type {Stash} from "~/lib/game/stash";
import {createKnocks, getPerson, getWaiting, Guest, skipKnocks} from "~/lib/game/story/knocks";
import {advanceStory, createStory, getDaySeconds, getLightShare, Story} from "~/lib/game/story/progress";
import {getWakeDay, getWaking, SleepNow} from "~/lib/game/story/sleep";
import {getThirst} from "~/lib/game/story/town";
import {createStreet, StreetKept} from "~/lib/game/story/streetDead";
import {getSurvival} from "~/lib/game/story/survival";
import {getWords} from "~/lib/game/story/words";
import Outbreak from "../../dead/Outbreak";
import Crowd, {Walker} from "../../people/Crowd";
import HomeLife from "./HomeLife";
import StreetDead, {BodyRoom, FieldCell, StreetNow, StreetPlace} from "./StreetDead";

// A whole night before the player's house as the map code builds it: the rules, the herd and the door together

const scenario = getSurvival();
// a fixed spot, wherever outbreak.json has the house: which of the dead comes by a door in the night depends on where the house stands,
// and a night slept through is only the same as one lain awake when none of them does while somebody waits there
Object.assign(scenario.outbreak.home, {lat: 25.117100, lon: 121.492738, facing: 17, from: [90, 303]});
const frame = getHouseFrame(scenario.outbreak.home);
const {scale} = frame;
const Ground = 20;
const Frame = 0.05;
const words = getWords();

interface World {
	street: StreetDead;
	outbreak: Outbreak;
	home: HomeLife;
	story: Story;
	sounds: string[];
	said: string[];
	/** Where each one was put down */
	came: {x: number; z: number}[];
	walkers: Walker[];
	calledOut: number;
	setDay(day: number): void;
	run(seconds: number, at: {x: number; z: number}, more?: Partial<StreetNow>, each?: () => void): void;
}

function build(day: number, {guests = [], kept = {}, isPhone = false, isInView = (): boolean => false, seed = 1}: {
	guests?: Guest[]; kept?: Partial<StreetKept>; isPhone?: boolean; isInView?: StreetPlace['isInView']; seed?: number;
} = {}): World {
	const origin = {x: Math.floor(frame.x) - 200, z: Math.floor(frame.z) - 200};
	const tile: CollisionTile = {
		position: origin, extrudedMesh: {positions: new Float32Array(0)}, interiors: [],
		instanceBuffers: new Map([['house2', {rawLOD0: new Float32Array([
			frame.x - origin.x, Ground, frame.z - origin.z, scale, Math.atan2(frame.fx, frame.fz)
		])}]])
	};
	const collision = new WalkCollision(() => [tile], 611, true);
	const outbreak = new Outbreak(5);
	const story = createStory(scenario, seed);
	const start = placeAtHouse(frame, 1);

	for (let i = 0; i < 3; i++) {
		collision.openNear(start.x, start.z, () => Ground);
	}

	const world = {outbreak, story, sounds: [], said: [], came: [], walkers: [], calledOut: 0} as World;
	const place = {
		getCollision: (): WalkCollision => collision, getGround: (): number => Ground, lookOf: (id: string): number => id.length % 5,
		playAt: (name: string): void => {
			world.sounds.push(name);
		},
		rise: (x: number, z: number, look: number, heading: number, more?: object): ReturnType<Outbreak['rise']> => {
			world.came.push({x, z});
			return outbreak.rise(x, z, look, heading, more);
		},
		isUp: (dead: ReturnType<Outbreak['rise']>): boolean => outbreak.isUp(dead),
		nameOf: (): string => '某人', findNeighbour: (): null => null, findShop: (): null => null, save: (): void => {}, getSeed: (): number => seed,
		say: (): void => {}, report: (text: string): void => {
			world.said.push(text);
		},
		isOpen: (x: number, z: number): boolean => {
			const pushed = collision.push(x, z, Ground, 0.5 * scale);

			return Math.hypot(pushed.x - x, pushed.z - z) < 0.01 && collision.findRoom(x, z) === null;
		},
		isInView, isPhone,
		hasRoom: (x: number, z: number, room: number): boolean => {
			const pushed = collision.push(x, z, Ground, room * scale);

			return Math.hypot(pushed.x - x, pushed.z - z) < 0.01;
		},
		// a row of arcades 30 m down the street
		isShaded: (x: number, z: number): boolean => Math.abs((x - frame.x) * frame.fz - (z - frame.z) * frame.fx) / scale > 20,
		callOut: (): void => {
			world.calledOut++;
		}
	};
	world.home = new HomeLife(scenario, words, 'suburb', place, {...createKnocks(), guests});
	world.street = new StreetDead(scenario, words, 'suburb', place, world.home, {...createStreet(), isLampOn: false, ...kept});
	world.setDay = (to): void => {
		advanceStory(scenario, story, to);
		world.street.pass(story);
	};
	world.run = (seconds, at, more = {}, each): void => {
		const now: StreetNow = {...at, scale, seconds: Frame, speed: 0, isCrouching: false, isUpstairs: false, car: null, ...more};
		const step = now.seconds;

		for (let t = 0; t < seconds - 1e-9; t += step) {
			world.home.scene.update(at.x, at.z, step, world.home.knocks.guests, seed);
			const leaf = world.home.scene['room']?.leaf;

			// as DoorSystem does
			if (leaf) {
				moveShutter(leaf.shutter, leaf.state, step, false);
			}

			world.street.update(now, story);
			const isIn = world.home.isInside(at.x, at.z);

			outbreak.update({
				...at, scale, seconds: step, light: null, night: true, day: 720, hasRefuge: true,
				player: now.car || now.isUpstairs ? null : {moving: now.speed > 0.5, indoors: isIn, noise: world.street.getNoise(now)},
				manner: world.street.manner, lures: world.street.lures, lead: world.street.lead,
				crowd: {walkers: world.walkers} as unknown as Crowd, isOut: () => true, allows: () => true,
				push: (x, z, radius, from) => collision.pushOnFoot(from, x, z, Ground, radius)
			});
			each?.();
		}
	};
	world.run(0.6, start);
	// whoever plays this far has been told of it before
	world.setDay(day - 0.02);
	world.said.length = 0;
	world.setDay(day);

	return world;
}

const inside = placeAtHouse(frame, -7, 1);
const metres = (a: {x: number; z: number}, b: {x: number; z: number}): number => Math.hypot(a.x - b.x, a.z - b.z) / scale;
const guestOf = (state: Guest['state'], id: string = 'a'): Guest => ({id, state, came: 3, since: 3, asked: 1});
/** Late in the third night: the one of that night has come */
const Late = 3.95;
/** The first lot of the last night has just come */
const First = scenario.events.find(({id}) => id === 'firstHorde').when.day + 0.02;

test('one comes walking along the road from afar, out of sight, and the seed says from which side', () => {
	const ways = [1, 1, 2, 3, 4, 5].map(seed => {
		const world = build(Late, {seed});
		world.run(2, inside);
		expect(world.came).toHaveLength(1);
		const [at] = world.came;

		expect(metres(at, inside)).toBeGreaterThan(40);
		expect(metres(at, inside)).toBeLessThan(63);

		// after a minute and a half it is about the house
		world.run(90, inside);
		expect(metres(world.outbreak.herd[0], world.home.scene.doorstep)).toBeLessThan(35);

		return Math.atan2(at.z - inside.z, at.x - inside.x);
	});

	expect(Math.abs(Math.sin((ways[0] - ways[1]) / 2))).toBeLessThan(0.3);
	// each from one of the directions of the file, and not all from the same
	const {from} = scenario.outbreak.home;
	const sides = ways.map(way => from.findIndex(one => Math.abs(Math.sin((way - one * Math.PI / 180) / 2)) < 0.2));
	expect(sides).not.toContain(-1);
	expect(new Set(sides).size).toBe(from.length);
});

test('by day, with no shade anywhere around, it stands in the open away from the house', () => {
	const world = build(Late, {});
	world.run(5, inside);
	const [dead] = world.outbreak.herd;
	world.setDay(4.1);
	world.run(90, inside);

	expect(dead.haunt).toMatchObject({isStill: true});
	expect(metres(dead.haunt, world.home.middle)).toBeGreaterThan(20);
});

test('nobody appears where the player would see it, and then from another side', () => {
	// half of the world is in plain sight
	const isInView = (x: number): boolean => x > inside.x;
	const worlds = [1, 2, 3, 4].map(seed => build(Late, {seed, isInView}));

	worlds.forEach(world => {
		world.run(8, inside);
		expect(world.came).toHaveLength(1);
		world.came.forEach(({x}) => expect(x).toBeLessThanOrEqual(inside.x));
	});
});

test('the one who was sent away is the one who comes, in the same clothes', () => {
	const scenarioGuest = Array.from({length: 40}, (_, i) => ({...guestOf('sentAway', `firstKnocks ${i}`), came: 2.6, since: 2.6}));
	const world = build(Late, {guests: scenarioGuest});
	world.run(1, inside);
	const [stray] = world.street.kept.strays;

	expect(stray.guest).toMatch(/^firstKnocks/);
	expect(world.outbreak.herd[0]).toMatchObject({tint: 0, look: `1 ${stray.guest}/0`.length % 5, runner: true});
});

test('with the door shut, no light and no steps, a whole horde walks about and leaves the house alone', () => {
	const world = build(First);

	for (let day = First + 0.02; day < 5.99; day += 0.02) {
		world.setDay(day);
		world.run(14.4, inside);
	}

	const {waves, most} = scenario.outbreak.dead.horde;
	expect(world.outbreak.herd.length).toBe(Math.min(most, waves.reduce((sum, count) => sum + count, 0)));
	// all of them from one side
	const ways = world.came.map(({x, z}) => Math.atan2(z - inside.z, x - inside.x));
	ways.forEach(way => expect(Math.cos(way - ways[0])).toBeGreaterThan(0.5));
	expect(world.street.kept.door).toBe(1);
	expect(world.home.isFrontShut).toBe(true);
	expect(world.outbreak.herd.some(({x, z}) => world.home.isInside(x, z))).toBe(false);
	// and some of them have been right before it
	expect(Math.min(...world.outbreak.herd.map(dead => metres(dead, world.home.scene.doorstep)))).toBeLessThan(25);
});

test('no wall is too thin to be seen between two squares of the ways home', () => {
	expect(FieldCell / 2).toBeLessThan(BodyRoom);
});

test('on a phone fewer of them are there at once', () => {
	const world = build(First, {isPhone: true});

	for (let day = First + 0.02; day < 5.99; day += 0.02) {
		world.setDay(day);
		world.run(3, inside);
	}

	expect(world.outbreak.herd).toHaveLength(scenario.outbreak.dead.horde.phoneMost);
});

/** Until the first of them gets at the door */
const runUntilBeaten = (world: World): void => {
	for (let t = 0; t < 120 && !world.street.isBanging; t++) {
		world.run(1, inside);
	}

	expect(world.street.isBanging).toBe(true);
};

test('the lamp brings them to the door: they beat on it until it gives way, and come in', () => {
	const world = build(First, {kept: {isLampOn: true}});
	runUntilBeaten(world);
	world.run(5, inside);
	expect(world.sounds.filter(name => name === 'door_thump').length).toBeGreaterThan(1);
	const {door} = world.street.kept;
	expect(door).toBeLessThan(1);
	expect(world.street.describeAttack(inside.x, inside.z)).toMatchObject({title: '外面在撞門', meter: door, buttons: [{key: 'L'}]});

	world.run(120, inside);
	expect(world.street.kept.door).toBe(0);
	expect(world.home.isFrontShut).toBe(false);
	expect(world.said).toContain(words.night.door.broken);
	// torn, not rolled up: it hangs there askew and does not move any more
	expect(world.home.scene.front).toMatchObject({isTorn: true, isOpen: false, lift: TornLift});
	expect(world.outbreak.herd.some(({x, z}) => world.home.isInside(x, z))).toBe(true);
	// past the furniture to where the player stands
	expect(Math.min(...world.outbreak.herd.map(dead => metres(dead, inside)))).toBeLessThan(1.5);
	// nobody can shut it, and by day it can be mended
	world.home.scene.shutFront();
	world.run(0.2, inside);
	expect(world.home.isFrontShut).toBe(false);
});

test('once it is dark and quiet again in there they go away from the door', () => {
	const world = build(First, {kept: {isLampOn: true}});
	runUntilBeaten(world);
	world.street.kept.isLampOn = false;
	world.run(25, inside);
	expect(world.street.isBanging).toBe(false);
	const {door} = world.street.kept;
	world.run(30, inside);
	expect(world.street.kept.door).toBe(door);
});

test('steps in the house are heard at the door, creeping is not; those who live there lean against it, and it holds longer', () => {
	const before = placeAtHouse(frame, 1.5, 0);
	const beat = (speed: number, isCrouching: boolean, guests: Guest[]): World => {
		const world = build(Late, {guests});
		world.run(1, inside);
		world.outbreak.herd.forEach(dead => Object.assign(dead, before, {runner: false}));
		world.run(25, inside, {speed, isCrouching});

		return world;
	};
	const alone = beat(6, false, []);
	const helped = beat(6, false, [guestOf('livesHere'), guestOf('shutIn', 'b')]);

	expect(beat(1.2, true, []).street.kept.door).toBe(1);
	expect(alone.street.kept.door).toBeLessThan(0.9);
	expect(helped.home.scene.helpers).toBe(1);
	expect(helped.street.kept.door).toBeGreaterThan(alone.street.kept.door + 0.03);
	expect(helped.street.describeAttack(inside.x, inside.z).note).toContain('1 個人在幫忙頂');
});

test('when it gives way those who live there run, and who is shut in stays', () => {
	const world = build(Late, {guests: [guestOf('livesHere'), guestOf('shutIn', 'b')], kept: {door: 0.02, isLampOn: true}});
	world.run(1, inside);
	world.outbreak.herd.forEach(dead => Object.assign(dead, placeAtHouse(frame, 1, 0)));
	world.run(12, inside);
	expect(world.street.kept.door).toBe(0);
	expect(world.home.knocks.guests.map(({state}) => state)).toEqual(['fled', 'shutIn']);
	expect(world.said.some(text => text.includes('某人'))).toBe(true);
});

test('an engine and steps upstairs draw them as well', () => {
	const away = placeAtHouse(frame, 20, 30);
	const world = build(Late);
	world.run(1, inside);
	const [dead] = world.outbreak.herd;
	Object.assign(dead, placeAtHouse(frame, 20, 55), {goal: null});
	world.run(1, away, {car: {...away, speed: 8}, speed: null});
	expect(dead.goal).toMatchObject({lure: 'call', x: away.x});

	Object.assign(dead, placeAtHouse(frame, 2, 0), {goal: null});
	world.run(0.5, inside, {isUpstairs: true, speed: 6});
	expect(dead.goal).toMatchObject({lure: 'call', x: world.home.middle.x});
	world.run(8, inside, {isUpstairs: true, speed: 0});
	expect(dead.goal).toBeNull();
});

test('by day it goes into the shade and stands there, and the people come out again', () => {
	const world = build(Late);
	world.run(20, inside);
	world.setDay(4.02);
	expect(world.calledOut).toBe(1);
	world.run(240, inside);
	const [dead] = world.outbreak.herd;
	const {x, z} = dead;

	expect(dead.haunt.isStill).toBe(true);
	world.run(10, inside);
	expect(metres(dead, {x, z})).toBeLessThan(0.6);
	expect(world.street.manner.run).toBe(0);
	// in the evening it is about again
	world.setDay(4 + getLightShare(scenario) + 0.015);
	world.run(1, inside);
	expect(dead.haunt.isStill).toBeUndefined();
});

test('opened again each is where it was; one struck down does not come back, one left behind does', () => {
	const world = build(Late);
	world.run(20, inside);
	const [dead] = world.outbreak.herd;
	const kept = JSON.parse(JSON.stringify(world.street.kept)) as StreetKept;
	const again = build(Late, {kept, isInView: () => true});

	again.run(Frame, inside);
	expect(again.came).toHaveLength(1);
	expect(metres(again.came[0], dead)).toBeLessThan(0.2);

	// left behind, and met again
	again.outbreak.herd = [];
	again.run(0.2, placeAtHouse(frame, 400, 0));
	expect(again.street.kept.strays).toHaveLength(1);

	world.outbreak.herd = [];
	world.run(1, inside);
	expect(world.street.kept.strays).toEqual([]);
	expect(world.outbreak.herd).toEqual([]);
});

test('a neighbour who is bitten runs home and turns nobody; somebody who waits at the door runs from one of them', () => {
	const world = build(Late, {guests: [guestOf('waits')]});
	world.run(1, inside);
	const at = placeAtHouse(frame, 4, 3);
	world.walkers.push({...at, heading: 0, look: 0, walking: false, phase: 0, resident: {id: 'n', home: null}});
	world.outbreak.herd.forEach(dead => Object.assign(dead, {...at, x: at.x + 0.5}));
	world.run(2, inside);

	expect(world.outbreak.fled.has('n')).toBe(true);
	expect(world.walkers[0].isHurried).toBe(true);
	expect(world.outbreak.sick.size + world.outbreak.gone.size).toBe(0);
	expect(world.home.knocks.guests[0].state).toBe('left');
	expect(world.said).toContain(words.knock.scared);
});

test('before the day on which there is something out there nobody goes in for the night; then the frightened do, at last all', () => {
	const moods = (day: number): boolean[] => {
		const world = build(day);
		world.run(Frame, inside);

		return ['panics', 'unsure'].map(mood => world.street.isHomeBound(mood));
	};

	expect(moods(1.8)).toEqual([false, false]);
	expect(moods(2.5)).toEqual([false, false]);
	expect(moods(2.8)).toEqual([true, false]);
	expect(moods(5.8)).toEqual([true, true]);
});

test('the door can only be mended by day with none of them near', () => {
	const door = placeAtHouse(frame, -4, -1.15);
	const night = build(Late, {kept: {door: 0.5}});
	night.run(1, inside);
	expect(night.street.describeHouse(door.x, door.z, true)).toMatchObject({title: '大門被撞鬆了', meter: 0.5, buttons: [{key: 'B', run: null}]});

	const day = build(4.1, {kept: {door: 0}});
	day.run(1, inside);
	expect(day.home.isFrontShut).toBe(false);
	day.street.describeHouse(door.x, door.z, true).buttons[0].run();
	// the shutter takes a moment to come down
	day.run(2.5, inside);
	expect(day.street.kept.door).toBe(1);
	expect(day.home.isFrontShut).toBe(true);
});

test('once the power is off the lamp cannot burn; the light in the hand is seen in the street, and not out of the shut house', () => {
	const world = build(4.9, {kept: {isLampOn: true}});
	const outside = placeAtHouse(frame, 6);
	const atPlayer = ({x, z}: {x: number; z: number}): boolean => world.street.lures.some(lure => Math.hypot(lure.x - x, lure.z - z) < 0.01 && lure.kind === 'call');

	world.run(0.2, outside);
	expect(atPlayer(outside)).toBe(false);
	expect(world.street.isLampSeen).toBe(true);

	world.street.hasPower = false;
	world.setDay(4.91);
	world.run(0.2, outside);
	expect(world.street.kept.isLampOn).toBe(false);
	expect(world.street.getSwitchAt(inside.x, inside.z)).toBeNull();
	expect(atPlayer(outside)).toBe(true);
	world.run(0.2, inside);
	expect(atPlayer(inside)).toBe(false);
});

describe('a night slept through (W8)', () => {
	const {outbreak: {town}} = scenario;
	const daySeconds = getDaySeconds(scenario);
	/** Whoever knocks goes on knocking: only then both nights are as long */
	const deaf = {...scenario, outbreak: {...scenario.outbreak, sleep: {...scenario.outbreak.sleep, knockWakes: false}}};

	/** What of the night is left the same way for whoever lies there, awake or asleep */
	interface Night {
		world: World;
		survivor: Survivor;
		stash: Stash;
		water: number;
		owed: number;
		/** The day on which one woke up, and why */
		woken: [number, string] | null;
		/** The day on which they first hit the door */
		banged: number | null;
	}

	/** The same as PeopleSystem does in every frame, and while one sleeps in every step of it */
	function pass(from: number, step: number, {isAsleep, ...options}: {isAsleep: boolean; guests?: Guest[]; kept?: Partial<StreetKept>; seed?: number}): Night {
		let draw = 11;
		const random = jest.spyOn(Math, 'random').mockImplementation(() => (draw = draw * 16807 % 2147483647) / 2147483647);
		const world = build(from, options);
		const night: Night = {world, survivor: {...createSurvivor(), food: 0.9}, stash: {meals: 6, water: 4, medicine: 0}, water: 0.9, owed: 0, woken: null, banged: null};
		const {home, street, story} = world;
		// those of the days before have been
		home.knocks.done = skipKnocks(scenario, story, 'suburb').done;
		const table = {owed: 0};
		const look = (day: number): SleepNow => ({
			day, isBanging: street.isBanging || street.isInHouse, turned: home.knocks.guests.filter(({state}) => state === 'turned').length,
			isKnocking: Boolean(getWaiting(home.knocks)), food: night.survivor.food, water: night.water, hp: 1
		});
		const wake = getWakeDay(scenario, from);
		const before = look(from);

		for (let day = from; day < wake && !night.woken;) {
			day = Math.min(wake, day + step / daySeconds);
			advanceStory(scenario, story, day);
			home.pass(story, inside.x, inside.z, scale, night.survivor, night.stash);
			street.pass(story);
			world.run(step, inside, {seconds: step});
			passTime(night.survivor, step, daySeconds);
			feedFamily(table, night.stash, home.lodgers, step, daySeconds);
			night.water = getThirst(town, night.water, story.areas.suburb.begun, step, daySeconds);
			night.banged ??= street.isBanging ? day : null;
			const why = isAsleep ? getWaking(deaf, wake, before, look(day)) : null;
			night.woken = why && [day, why];
		}

		night.owed = table.owed;
		random.mockRestore();

		return night;
	}

	test('comes out as for somebody who lay awake: hunger, thirst, the store, those who came, the door and the street', () => {
		// quiet, dry, somebody at the table and somebody in the back room, neither of them bitten
		const well = Array.from({length: 60}, (_, i) => `firstKnocks ${i + 10}`).filter(id => getPerson(scenario, 1, id).kind === 'cut');
		const guests = (): Guest[] => [{...guestOf('livesHere', well[0]), came: 4.3, since: 4.3}, {...guestOf('shutIn', well[1]), came: 4.4, since: 4.4}];
		const awake = pass(4.7, 1 / 30, {isAsleep: false, guests: guests()});
		const asleep = pass(4.7, 0.1, {isAsleep: true, guests: guests()});

		expect(asleep.woken[1]).toBe('morning');
		expect(asleep.woken[0]).toBeCloseTo(5, 6);
		expect(asleep.world.story).toEqual(awake.world.story);
		expect(asleep.survivor.food).toBeCloseTo(awake.survivor.food, 3);
		expect(asleep.water).toBeCloseTo(awake.water, 3);
		expect(asleep.water).toBeLessThan(0.9);
		expect(asleep.stash).toEqual(awake.stash);
		expect(asleep.owed).toBeCloseTo(awake.owed, 3);

		// whoever had to walk here counts as waiting from a tenth of a second sooner or later: that may be the next step of the story
		const [slept, lay] = [asleep, awake].map(({world: {home: {knocks}}}) => knocks);
		const timeless = ({guests: all, ...rest}: typeof slept): object => ({...rest, guests: all.map(one => ({...one, since: 0}))});

		expect(timeless(slept)).toEqual(timeless(lay));
		slept.guests.forEach(({since}, i) => expect(Math.abs(since - lay.guests[i].since)).toBeLessThan(1 / 48 + 1e-6));

		const {door, done, isLampOn, strays} = asleep.world.street.kept;
		expect({door, done, isLampOn}).toEqual({door: awake.world.street.kept.door, done: awake.world.street.kept.done, isLampOn: false});
		expect(strays.map(({id, guest}) => [id, guest])).toEqual(awake.world.street.kept.strays.map(({id, guest}) => [id, guest]));
		expect(strays.length).toBeGreaterThan(0);
	});

	test('with the lamp on they come to the door, which wakes one up; for one who is awake they come too', () => {
		const night = (isAsleep: boolean, step: number): Night => pass(3.7, step, {isAsleep, kept: {isLampOn: true}});
		const [awake, asleep] = [night(false, 1 / 30), night(true, 0.1)];

		expect(asleep.woken[1]).toBe('banged');
		expect(asleep.world.street.kept.door).toBeGreaterThan(0.9);
		expect(awake.banged).not.toBeNull();
		// within a quarter of an hour on the clock: they do not walk the same steps
		expect(Math.abs(asleep.woken[0] - awake.banged)).toBeLessThan(0.05);
	});

	test('somebody who turns behind the shut door wakes one up at that very hour', () => {
		const bitten = Array.from({length: 60}, (_, i) => `firstKnocks ${i + 10}`).find(id => getPerson(scenario, 1, id).kind === 'bitten');
		const {turnsIn} = getPerson(scenario, 1, bitten);
		const came = 3.8 - turnsIn / 24;
		const night = pass(3.7, 0.1, {isAsleep: true, guests: [{...guestOf('shutIn', bitten), came, since: came}]});

		expect(night.woken[1]).toBe('turned');
		expect(night.woken[0]).toBeGreaterThanOrEqual(3.8 - 1e-6);
		expect(night.woken[0]).toBeLessThan(3.81);
		expect(night.world.home.knocks.guests[0]).toMatchObject({state: 'turned', isShut: true});
	});
});

test('once they are in, what is put away downstairs goes to waste, wherever the player is, and no longer than they are there (W8)', () => {
	const world = build(5.8, {kept: {door: 0, strays: [{id: 'firstHorde 0 0'}], done: {firstHorde: 4}}});
	const stash = {meals: 3, water: 5, medicine: 1};
	const {rummageSeconds} = scenario.outbreak.dead.door;
	const upstairs = {speed: null as number, isUpstairs: true};

	world.run(1, inside, upstairs);
	const [dead] = world.outbreak.herd;
	Object.assign(dead, inside);
	expect(world.street.isInHouse).toBe(true);

	for (let t = 0; t < rummageSeconds * 3.5; t += 0.5) {
		Object.assign(dead, inside);
		world.street.rummage({stash}, 0.5);
	}

	// of what there is most of, first
	expect(stash).toEqual({meals: 2, water: 3, medicine: 1});
	expect(world.said).toContain(words.night.door.spoils);

	Object.assign(dead, placeAtHouse(frame, 12));
	world.street.rummage({stash}, 100);
	expect(stash).toEqual({meals: 2, water: 3, medicine: 1});
	expect(world.said[world.said.length - 1]).toContain('3');

	// behind a door that holds nothing is touched
	world.street.kept.door = 0.1;
	Object.assign(dead, inside);
	world.street.rummage({stash}, 100);
	expect(stash).toEqual({meals: 2, water: 3, medicine: 1});
});
