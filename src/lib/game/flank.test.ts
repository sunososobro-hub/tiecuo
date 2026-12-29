// The others cut the way off (#851): chased in the open, with and without any going round
import {createHuman, createInfection, createTurned, InfectionWorld, updateInfection} from './infection';
import {applyTuning} from './tuning';

afterEach(() => applyTuning());

const Open: InfectionWorld = {scale: 1, allows: () => true, push: (from, x, z) => ({x, z}), canSee: () => true};

function seeded(seed: number): () => number {
	return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

/** Five of the dead behind one who runs: seconds until caught, and whether one of them ever got ahead */
function chase(seed: number): {seconds: number; wasAhead: boolean} {
	const random = seeded(seed);
	const game = createInfection({x: 0, z: 0});
	const prey = createHuman({x: 0, z: 0}, 0, random);
	Object.assign(prey, {mood: 'flee', heading: 0, way: 0});
	game.humans.push(prey);

	for (let i = 0; i < 5; i++) {
		game.turned.push(createTurned({x: (i - 2) * 4, z: -10}, 0, 0, 0, random));
	}

	game.total = 6;
	let wasAhead = false;
	let seconds = 0;

	for (; seconds < 60 && game.humans.length > 0; seconds += 0.05) {
		game.centre = {x: prey.x, z: prey.z};
		updateInfection(game, null, Open, 0.05, random);
		wasAhead ||= game.turned.some(one => (
			(one.x - prey.x) * Math.sin(prey.heading) + (one.z - prey.z) * Math.cos(prey.heading) > 2
		));
	}

	return {seconds, wasAhead};
}

test('some get round to the front, and one who runs is caught sooner for it', () => {
	const runs = (flankShare: number): {caught: number; ahead: number} => {
		applyTuning({chase: {flankShare}});
		const all = Array.from({length: 40}, (_, i) => chase(i + 1));

		return {caught: all.reduce((sum, one) => sum + one.seconds, 0) / all.length, ahead: all.filter(one => one.wasAhead).length};
	};
	const behind = runs(0);
	const round = runs(0.4);

	if (process.env.SHOW) {
		console.log({behind, round});
	}

	expect(round.ahead).toBeGreaterThan(behind.ahead);
	expect(round.caught).toBeLessThanOrEqual(behind.caught);
});
