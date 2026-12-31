// Nobody walks through a wall (#789): 90 seconds of the game without pictures, on real tiles with fixed seeds, and after every step of
// every body it is asked whether its middle went through a wall, or stands inside a building or in deep water.
// Tiles: our own map of 2026-12-26 and 2026-12-28, © OpenStreetMap contributors (ODbL), buildings also from Overture (CC BY 4.0).
// The ground is flat here (no height data), and hip roofs are left out (straight skeleton), so "inside" is counted low
import {beforeAll, expect, it, jest} from "@jest/globals";
import loadPlace, {Place} from "./loadPlace";
import playGame, {Counts} from "./playGame";

const Places: [string, string][] = [['54921_28023', 'fishing village, Yehliu'], ['54882_28049', 'city, Luzhou'], ['54949_28043', 'hill town, Jiufen']];
const Seeds = [1, 2, 3, 4, 5];

beforeAll(() => {
	(<const>['log', 'warn', 'error', 'info']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

/** The longest step the game takes (`MaxDeltaTime`, a phone that falls behind), and 30 pictures a second */
export const Long = 0.1;
export const Short = 1 / 30;

const places: Map<string, Place> = new Map();

const play = async (tile: string, name: string, step: number): Promise<Counts> => {
	const place = places.get(tile) ?? await loadPlace(tile);
	places.set(tile, place);
	const all = Seeds.map(seed => playGame(place, seed, step));

	process.stdout.write(`${name}, steps of ${step.toFixed(3)} s:\n${all.map((c, i) => `  seed ${Seeds[i]} ${JSON.stringify(c)}`).join('\n')}\n`);

	return all.reduce((sum, c) => ({
		through: sum.through + c.through, mine: sum.mine + c.mine, inside: sum.inside + c.inside, indoors: sum.indoors + c.indoors,
		water: sum.water + c.water, stuck: sum.stuck + c.stuck
	}));
};

/** One file for each step, as Jest runs files side by side but not the tests in one (#1104) */
export default (kind: string, step: number): void => it.each(Places)(`nobody goes through a wall in ${kind} steps: %s %s`, async (tile, name) => {
	const sum = await play(tile, name, step);

	expect(sum).toMatchObject({through: 0, mine: 0, inside: 0, water: 0, stuck: 0});
}, 300000);
