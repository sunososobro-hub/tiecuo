import {getRadar, onRadar, radarLiving, setRadar, tally} from "./radar";
import {bite, createHuman, createInfection, InfectionWorld} from "./infection";
import {createIsland, People, readHunt, restoreIsland} from "./island";

const open: InfectionWorld = {scale: 1, allows: () => true, push: (_, x, z) => ({x, z}), canSee: () => true};
const half = (): number => 0.5;

test('a bite takes one from the living and gives the player one more', () => {
	const island = createIsland();
	const game = createInfection({x: 0, z: 0});
	island.live[0]--;
	game.humans.push(createHuman({x: 1, z: 0}, 0, half));
	expect(tally(island, game)).toEqual({live: People, dead: 0});

	expect(bite(game, {x: 0, z: 0, yaw: 0, speed: 0}, open, half)).not.toBeNull();
	expect(tally(island, game)).toEqual({live: People - 1, dead: 1});
});

test('a new game starts from none, a kept one with what it had', () => {
	expect(tally(createIsland(), createInfection({x: 0, z: 0}))).toEqual({live: People, dead: 0});

	const kept = createIsland();
	kept.live[0] -= 1;
	kept.dead[0] += 1;
	const saved = readHunt(JSON.stringify({version: 1, live: kept.live, dead: kept.dead, time: 9, lat: 22.6664, lon: 121.4738}));
	const back = saved ? restoreIsland(saved) : kept;
	expect(tally(back, createInfection({x: 0, z: 0}))).toEqual({live: People - 1, dead: 1});
});

test('whoever hides and was not found has no dot', () => {
	const [walking, behindWall, inBed, pulledOut] = [0, 1, 2, 3].map(x => createHuman({x, z: 0}, 0, half));
	Object.assign(behindWall, {mood: 'hide'});
	Object.assign(inBed, {mood: 'hide', held: 'hidden'});
	Object.assign(pulledOut, {mood: 'hide', held: 'out'});

	expect(radarLiving([walking, behindWall, inBed, pulledOut])).toEqual([walking, pulledOut]);
});

test('the small map is told when it comes and goes', () => {
	const seen: boolean[] = [];
	const stop = onRadar(isOn => seen.push(isOn));
	const radar = {living: [] as {x: number; z: number}[], dead: [] as {x: number; z: number}[], open: (): void => {}};
	setRadar(radar);
	setRadar({...radar});
	setRadar(null);
	stop();

	expect(seen).toEqual([false, true, false]);
	expect(getRadar()).toBeNull();
});
