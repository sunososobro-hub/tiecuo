// The turned with nobody left round about (#820): a minute without pictures, nobody stands about
import {createInfection, createTurned, Hunter, InfectionWorld, updateInfection} from "./infection";

const createRandom = (seed: number) => (): number => {
	seed = seed + 0x6D2B79F5 | 0;
	let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
	t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;

	return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
};

/** Open ground with one long wall across */
const world: InfectionWorld = {
	scale: 1,
	allows: (x, z) => !(Math.abs(z - 12) < 1 && Math.abs(x) < 15),
	push: (from, x, z) => (world.allows(x, z) ? {x, z} : {x, z: from.z}),
	canSee: (a, b) => {
		for (let i = 1; i < 40; i++) {
			if (!world.allows(a.x + (b.x - a.x) * i / 40, a.z + (b.z - a.z) * i / 40)) {
				return false;
			}
		}

		return true;
	}
};

/** The share of the turned that stood on one spot for more than 3 s within a minute */
function share(scent: {x: number; z: number} | null, me: Hunter | null, seed: number): number {
	const random = createRandom(seed);
	const game = createInfection({x: 0, z: 0});
	game.total = 6;
	game.scent = scent;

	for (let i = 0; i < 5; i++) {
		game.turned.push(createTurned({x: i * 0.7, z: 3}, 0, 0, 0, random));
	}

	const anchors = game.turned.map(({x, z}) => ({x, z, since: 0, worst: 0}));

	for (let time = 0; time < 60; time += 1 / 30) {
		updateInfection(game, me, world, 1 / 30, random);
		game.turned.forEach((one, i) => {
			const anchor = anchors[i];

			if (Math.hypot(one.x - anchor.x, one.z - anchor.z) > 0.3) {
				Object.assign(anchor, {x: one.x, z: one.z, since: time});
			}

			anchor.worst = Math.max(anchor.worst, time - anchor.since);
		});
	}

	return anchors.filter(anchor => anchor.worst > 3).length / anchors.length;
}

test.each([
	['towards the next of the living', {x: 0, z: 300}],
	['with nothing to smell', null]
])('nobody round about, %s: hardly any of the turned stands for more than 3 s', (_, scent) => {
	let sum = 0;

	for (let seed = 1; seed <= 10; seed++) {
		sum += share(scent, {x: 0, z: 0, yaw: 0, speed: 0}, seed);
	}

	console.log('standing share', sum / 10);
	expect(sum / 10).toBeLessThan(0.1);
});
