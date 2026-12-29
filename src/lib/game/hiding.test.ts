import {bite, createInfection, InfectionWorld, populate, updateInfection} from "./infection";
import {createHiding, Hide, mostHidden, Places, openShare, reachable, search, slipAway, Spot, spotKey, updateHiding} from "./hiding";
import {createScreams, ScreamNames} from "./screams";
import {createRandom} from "../../street/interior";
import {Rooms} from "../../app/world/interiors/furnish";

const world: InfectionWorld = {
	scale: 1, allows: () => true, push: (_, x, z) => ({x, z}), canSee: () => true
};
const spot: Spot = {kind: 'bed', x: 40, z: 0, floor: 0, heading: 0};

const start = (): ReturnType<typeof createInfection> => {
	const game = createInfection({x: 0, z: 0});
	const random = createRandom(1);

	while (populate(game, world, 4, random) > 0) {
		// until everybody is there
	}

	return game;
};

describe('hiding', () => {
	test('keeps a hidden one still, out of sight and out of reach until the place is searched', () => {
		const game = start();
		const hiding = createHiding();
		const blind: InfectionWorld = {...world, canSee: () => false};
		const hider = slipAway(hiding, game, [spot], {x: 0, z: 0}, blind, 1);

		expect(hider).not.toBeNull();
		updateInfection(game, {x: 39.5, z: 0, yaw: 0, speed: 3}, world, 0.5);
		expect([hider.human.x, hider.human.z]).toEqual([40, 0]);
		game.wait = 0;
		const others = game.humans.filter(human => human !== hider.human);
		others.forEach(human => human.x += 500);
		expect(bite(game, {x: 39.5, z: 0, yaw: 0, speed: 0}, world)).toBeNull();

		const me = {x: 40, z: 1};
		expect(reachable([spot], me, 0, world)).toBe(spot);
		// not from the other side of a wall (#793)
		expect(reachable([spot], me, 0, {...world, canSee: () => false})).toBeNull();
		search(hiding, spot);
		const events: string[] = [];
		// nothing is known until it is open
		expect(updateHiding(hiding, game, me, world, 0.1)).toEqual([]);
		expect(hider.phase).toBe('hidden');

		for (let i = 0; i < 60; i++) {
			events.push(...updateHiding(hiding, game, me, world, 0.1).map(e => e.kind));
		}

		expect(events).toEqual(['opened', 'out', 'fled']);
		expect(openShare(hiding, spotKey(spot))).toBe(1);
		expect(hider.human.held).toBeUndefined();
		expect(hider.human.mood).toBe('flee');
		// searched once: it stays open and says nothing again
		search(hiding, spot);
		expect(updateHiding(hiding, game, me, world, 1)).toEqual([]);
		expect(reachable([spot], me, 0, world, hiding.searched)).toBeNull();
	});

	test('reaches a piece that hides its own middle from the front of it', () => {
		const inPiece: InfectionWorld = {...world, canSee: (_, to) => to.z !== 0};

		expect(reachable([{...spot, kind: 'wardrobe'}], {x: 40, z: 1}, 0, inPiece)).not.toBeNull();
	});

	test('never takes somebody near the player, and no more than the most', () => {
		const game = start();
		const hiding = createHiding();
		const blind: InfectionWorld = {...world, canSee: () => false};
		const spots = Array.from({length: 20}, (_, i): Spot => ({...spot, x: 100 + i * 3}));

		for (let i = 0; i < 30; i++) {
			slipAway(hiding, game, spots, {x: 0, z: 0}, blind, 1);
		}

		expect(hiding.hiders.length).toBe(mostHidden(spots.length));
		expect(slipAway(createHiding(), start(), [{...spot, x: 2}], {x: 0, z: 0}, blind, 1)).toBeNull();
	});

	test('more hide where there is more to hide in', () => {
		expect([mostHidden(1), mostHidden(15), mostHidden(100)]).toEqual([Hide.fewest, 5, Hide.most]);
		// every piece of the list is one the rooms are furnished with
		const furnished = new Set(Object.values(Rooms).flatMap(([must, may]) => [...must, ...may]));
		Object.values(Places).forEach(({model}) => expect(furnished).toContain(model));
	});

	test('does not scream the same twice in a row', () => {
		const scream = createScreams(() => 0);
		const names = [scream('found', true, 0), scream('found', true, 0), scream('bitten', false, 0)];

		expect(names[0]).not.toBe(names[1]);
		names.forEach(name => expect(ScreamNames).toContain(name));
		expect(scream('chase', true, 10)).not.toBeNull();
		expect(scream('chase', false, 11)).toBeNull();
	});
});
