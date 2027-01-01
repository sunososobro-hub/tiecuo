// The last fifty of the island (#811): one who follows the signs finds every one of them, and sooner than one who looks about.
// Through the real arrow (`heat.ts`) and the real people round the player (`near.ts`), on open ground: nobody runs or hides, so
// the seconds are good for comparing and no more.   SHOW=1 npx jest lastFew
import Near from "./near";
import {findLead, Heat} from "../../../lib/game/heat";
import {createInfection, InfectionWorld} from "../../../lib/game/infection";
import {createIsland, findCell, getCentre, IslandState, countLive} from "../../../lib/game/island";
import MathUtils from "~/lib/math/MathUtils";

const Scale = 1 / Math.cos(22.66 * Math.PI / 180);
const world: InfectionWorld = {scale: Scale, allows: () => true, push: (_, x, z) => ({x, z}), canSee: () => true};
const middle = (i: number): {x: number; z: number} => {
	const {lat, lon} = getCentre(i);
	const {x, y} = MathUtils.degrees2meters(lat, lon);

	return {x, z: y};
};

const middles = createIsland().live.map((_, i) => middle(i));
const createRandom = (seed: number): () => number => () => (seed = seed * 16807 % 2147483647) / 2147483647;

/** Fifty of the two thousand are left, each as likely as any other */
function leftOver(random: () => number): IslandState {
	const island = createIsland();

	for (let left = countLive(island); left > Heat.few; left--) {
		let which = Math.floor(random() * left);
		island.live[island.live.findIndex(n => (which -= n) < 0)]--;
	}

	return island;
}

/** Seconds till nobody is left: on a scooter between people, on foot near them. `hasSigns` false: cell after cell, the nearest not seen yet */
function playOut(seed: number, hasSigns: boolean): number {
	const random = createRandom(seed);
	const island = leftOver(random);
	const me = middle(findCell(22.66045, 121.47445));
	const game = createInfection(me);
	const near = new Near(game, island, 4, random);
	const unseen = new Set(island.live.keys());
	const Step = 0.5;
	let wait = 0;
	let time = 0;

	for (; countLive(island) + game.humans.length > 0 && time < 6 * 3600; time += Step) {
		near.update(me, world, Step);
		wait -= Step;
		const far = (at: {x: number; z: number}): number => Math.hypot(at.x - me.x, at.z - me.z) / Scale;
		let goal: {x: number; z: number} = findLead(game.humans, hasSigns ? island.live : [], me);

		if (!goal) {
			const next = [...unseen].reduce((a, b) => far(middles[b]) < far(middles[a]) ? b : a);
			goal = middles[next];

			if (far(goal) < 5) {
				unseen.delete(next);

				// once round the island and some are left: round again
				if (unseen.size === 0) {
					island.live.forEach((_, i) => unseen.add(i));
				}
			}
		}

		const isPerson = game.humans.length > 0;
		const reach = Math.min(far(goal), (isPerson ? 3.9 : 12) * Step);

		if (far(goal) > 0) {
			const share = reach / far(goal);
			Object.assign(me, {x: me.x + (goal.x - me.x) * share, z: me.z + (goal.z - me.z) * share});
		}

		const caught = wait <= 0 && game.humans.findIndex(one => far(one) < 1.5);

		if (typeof caught === 'number' && caught >= 0) {
			game.humans.splice(caught, 1);
			wait = 2;
		}
	}

	return time;
}

test('with the signs the last fifty are all found, sooner than without', () => {
	const seeds = [3, 17, 101, 999, 4242];
	const signs = seeds.map(seed => playOut(seed, true));
	// to look about takes as long each time
	const blind = seeds.slice(0, 2).map(seed => playOut(seed, false));
	const mean = (all: number[]): number => all.reduce((a, b) => a + b) / all.length;

	if (process.env.SHOW) {
		console.log({signs, blind, mean: [signs, blind].map(mean)});
	}

	expect(Math.max(...signs)).toBeLessThan(3600);
	expect(mean(signs)).toBeLessThan(mean(blind) * 0.7);
});
