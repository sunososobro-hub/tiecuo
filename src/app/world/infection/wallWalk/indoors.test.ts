// Indoors (#821): nobody is in a wall or a piece of furniture, sunk into a floor or left with the face to a wall, on real tiles
// with fixed seeds. The same tiles and the same made-flat land as `wallWalk.test.ts`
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
import loadPlace from "./loadPlace";
import playIndoors, {Counts} from "./playIndoors";
import {Tuning} from "~/lib/game/tuning";

const Places: [string, string][] = [['54921_28023', 'fishing village, Yehliu'], ['54882_28049', 'city, Luzhou'], ['54949_28043', 'hill town, Jiufen']];
const Seeds = [1, 2, 3, 4, 5];

beforeAll(() => {
	// the watching player here never bites: without this the others would leave everybody to him for good (#855)
	Tuning.game.packLeaveBite = 0;
	(<const>['log', 'warn', 'error', 'info']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

it.each(Places)('indoors: %s %s', async (tile, name) => {
	const place = await loadPlace(tile);
	const all: Counts[] = Seeds.map(seed => playIndoors(place, seed));

	process.stdout.write(`${name}:\n${all.map((c, i) => `  seed ${Seeds[i]} ${JSON.stringify(c)}`).join('\n')}\n`);

	all.forEach(c => {
		expect(c).toMatchObject({wall: 0, through: 0, feet: 0, facing: 0, limbs: 0, landing: 0});
		expect(c.people).toBeGreaterThan(0);
		expect(c.down).toBeGreaterThan(0);
		// not by leaving everybody on the feet
		expect(c.upright).toBeLessThan(c.down / 4);
	});
}, 300000);
