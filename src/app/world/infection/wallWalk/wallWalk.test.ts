// Nobody walks through a wall (#789): 90 seconds of the game without pictures, on real tiles with fixed seeds, and after every step of
// every body it is asked whether its middle went through a wall, or stands inside a building or in deep water.
// Tiles: our own map of 2026-12-26 and 2026-12-28, © OpenStreetMap contributors (ODbL), buildings also from Overture (CC BY 4.0).
// The ground is flat here (no height data), and hip roofs are left out (straight skeleton), so "inside" is counted low
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {buildFromPolygon: (): null => null}}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const data = (jest.requireActual("fs") as typeof import("fs")).readFileSync(`${__dirname}/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import {beforeAll, expect, it, jest} from "@jest/globals";
import loadPlace, {Place} from "./loadPlace";
import playGame, {Counts} from "./playGame";

const Places: [string, string][] = [['54921_28023', 'fishing village, Yehliu'], ['54882_28049', 'city, Luzhou'], ['54949_28043', 'hill town, Jiufen']];
const Seeds = [1, 2, 3, 4, 5];

beforeAll(() => {
	(<const>['log', 'warn', 'error', 'info']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

/** The longest step the game takes (`MaxDeltaTime`, a phone that falls behind), and 30 pictures a second */
const Long = 0.1;
const Short = 1 / 30;

const places: Map<string, Place> = new Map();

const play = async (tile: string, name: string, step: number): Promise<Counts> => {
	const place = places.get(tile) ?? await loadPlace(tile);
	places.set(tile, place);
	const all = Seeds.map(seed => playGame(place, seed, step));

	process.stdout.write(`${name}, steps of ${step.toFixed(3)} s:\n${all.map((c, i) => `  seed ${Seeds[i]} ${JSON.stringify(c)}`).join('\n')}\n`);

	return all.reduce((sum, c) => ({
		through: sum.through + c.through, mine: sum.mine + c.mine, inside: sum.inside + c.inside,
		water: sum.water + c.water, stuck: sum.stuck + c.stuck
	}));
};

it.each(Places)('nobody goes through a wall in short steps: %s %s', async (tile, name) => {
	const sum = await play(tile, name, Short);

	expect([sum.through, sum.mine, sum.water]).toEqual([0, 0, 0]);
}, 300000);

// Not asked for nothing yet: the living and the dead take their whole step at once, and a long one ends beyond the wall,
// from where `push` puts them out on the far side. The counts are printed; the fix waits for the files of #770
it.each(Places)('counts what long steps do: %s %s', async (tile, name) => {
	const sum = await play(tile, name, Long);

	expect(sum.mine).toBe(0);
}, 300000);
