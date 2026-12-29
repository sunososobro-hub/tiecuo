import Near, {NearRules} from "./near";
import {createInfection, createTurned, InfectionWorld} from "../../../lib/game/infection";
import {countDead, countLive, createIsland, People} from "../../../lib/game/island";

const open: InfectionWorld = {scale: 1, allows: () => true, push: (_, x, z) => ({x, z}), canSee: () => true};
/** Cell 0 within 300 metres of the start, sea beyond */
const cellAt = ({x}: {x: number}): number => Math.abs(x) < 300 ? 0 : -1;

const create = (): {game: ReturnType<typeof createInfection>; island: ReturnType<typeof createIsland>; near: Near} => {
	const game = createInfection({x: 0, z: 0});
	const island = createIsland();
	island.live[0] += 500;
	let seed = 0;

	return {game, island, near: new Near(game, island, 6, () => (seed = (seed + 0.137) % 1), cellAt)};
};

test('some of a cell stand round the player and go back when left behind: nobody is lost', () => {
	const {game, island, near} = create();

	for (let i = 0; i < 20; i++) {
		near.update({x: 0, z: 0}, open, 1);
	}

	expect(game.humans.length).toBe(NearRules.living);
	expect(countLive(island) + game.humans.length).toBe(People + 500);
	const kept = near.count();
	expect(countLive(kept)).toBe(People + 500);

	near.update({x: 1000, z: 0}, open, 1);
	expect(game.humans).toHaveLength(0);
	expect(countLive(island)).toBe(People + 500);
});

test('never more bodies than the street had, and the far dead make room', () => {
	const {game, island, near} = create();

	for (let i = 0; i < NearRules.bodies; i++) {
		game.turned.push(createTurned({x: i < 7 ? 2 : 40, z: i}, 0, 0, 0, () => 0.5));
	}

	for (let i = 0; i < 40; i++) {
		near.update({x: 0, z: 0}, open, 1);
		expect(game.humans.length + game.turned.length).toBeLessThanOrEqual(NearRules.bodies);
	}

	expect(game.humans.length).toBe(7);
	expect(countDead(island) + game.turned.length).toBe(NearRules.bodies);
});

test('a jump (#849): everybody back into the counts, then one quarry and one after it, nobody appears too near', () => {
	const {game, island, near} = create();
	island.dead[0] = 5;
	near.update({x: 0, z: 0}, open, 1);
	near.clear();
	expect(game.humans.length + game.turned.length).toBe(0);
	expect(countLive(island)).toBe(People + 500);
	expect(countDead(island)).toBe(5);

	near.stage(0, {x: 32, z: 0}, {x: 20, z: 0});
	expect([game.humans.length, game.turned.length]).toEqual([1, 1]);
	expect(countLive(near.count())).toBe(People + 500);

	near.quiet = {x: 0, z: 0, radius: 30};

	for (let i = 0; i < 20; i++) {
		near.update({x: 0, z: 0}, open, 1);
	}

	for (const one of game.humans) {
		expect(Math.hypot(one.x, one.z)).toBeGreaterThanOrEqual(30);
	}
});
