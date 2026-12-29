import {describe, expect, it} from "@jest/globals";
import {bite, createHuman, createInfection, InfectionWorld, updateInfection} from "./infection";
import {createPounce, findPrey, stopPounce, updatePounce, startPounce} from "./pounce";
import {Tuning} from "./tuning";

const open: InfectionWorld = {scale: 1, allows: () => true, push: (from, x, z) => ({x, z}), canSee: () => true};
const me = {x: 0, z: 0, yaw: 0};

const create = (...at: [number, number][]): ReturnType<typeof createInfection> => {
	const game = createInfection({x: 0, z: 0});
	game.humans.push(...at.map(([x, z]) => createHuman({x, z}, 0, () => 0.5)));
	game.total = game.humans.length;

	return game;
};

describe('the leap of the dead (#858)', () => {
	it('takes only one ahead, in reach and with a free way', () => {
		expect(findPrey(create([-3, 0], [0, 3], [20, 0], [0.5, 0]), me, open)).toBeNull();
		const game = create([5, 0], [3, 0.2]);
		expect(findPrey(game, me, open)).toBe(game.humans[1]);
		expect(findPrey(game, me, {...open, canSee: () => false})).toBeNull();
		expect(findPrey(game, me, {...open, push: from => from})).toBeNull();
	});

	it('pins them, turns them without anybody else taking them, and then rests', () => {
		const game = create([4, 0]);
		const pounce = createPounce();
		const prey = startPounce(pounce, game, me, open);
		expect(prey.held).toBe('down');

		let landings = 0, turned = null;

		for (let i = 0; i < 100 && !turned; i++) {
			expect(bite(game, {x: 4, z: 0, yaw: 0, speed: 0}, open)).toBeNull();
			updateInfection(game, {x: 0, z: 0, yaw: 0, speed: 0}, open, 0.05);
			const step = updatePounce(pounce, game, open, 0.05);
			landings += step?.isLanding ? 1 : 0;
			turned = step?.turned ?? null;
		}

		expect(landings).toBe(1);
		expect([turned.x, turned.z]).toEqual([4, 0]);
		expect(game.humans.length).toBe(0);
		expect(pounce.rest).toBe(Tuning.game.pounceRest);
		game.humans.push(createHuman({x: 3, z: 0}, 0, () => 0.5));
		expect(startPounce(pounce, game, me, open)).toBeNull();
		updatePounce(pounce, game, open, Tuning.game.pounceRest);
		expect(startPounce(pounce, game, me, open)).toBeTruthy();
	});

	it('lets go when broken off', () => {
		const game = create([4, 0]);
		const pounce = createPounce();
		const prey = startPounce(pounce, game, me, open);
		stopPounce(pounce);
		expect(prey.held).toBeUndefined();
	});
});
