// Indoors (#821): nobody is in a wall or a piece of furniture, sunk into a floor or left with the face to a wall, on real tiles
// with fixed seeds. The same tiles and the same made-flat land as `wallWalkCases.ts`
import {beforeAll, expect, it, jest} from "@jest/globals";
import loadPlace from "./loadPlace";
import playIndoors, {Counts} from "./playIndoors";
import {Tuning} from "~/lib/game/tuning";

export const Seeds = [1, 2, 3, 4, 5];

beforeAll(() => {
	// the watching player here never bites: without this the others would leave everybody to him for good (#855)
	Tuning.game.packLeaveBite = 0;
	(<const>['log', 'warn', 'error', 'info']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

/** The seeds of a place may lie in two files: Jest runs files side by side but not the tests in one (#1104) */
export default (places: [string, string, number[]?][]): void => it.each(places)('indoors: %s %s', async (tile, name, seeds = Seeds) => {
	const place = await loadPlace(tile);
	const all: Counts[] = seeds.map(seed => playIndoors(place, seed));

	process.stdout.write(`${name}:\n${all.map((c, i) => `  seed ${seeds[i]} ${JSON.stringify(c)}`).join('\n')}\n`);

	all.forEach(c => {
		expect(c).toMatchObject({wall: 0, through: 0, feet: 0, facing: 0, limbs: 0, landing: 0});
		expect(c.people).toBeGreaterThan(0);
		expect(c.down).toBeGreaterThan(0);
		// not by leaving everybody on the feet
		expect(c.upright).toBeLessThan(c.down / 4);
	});
}, 300000);
