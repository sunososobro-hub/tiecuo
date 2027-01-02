// The way of a run along the real roads (#1442). One tile of Taipei and nothing around it, © OpenStreetMap contributors (ODbL)
/** So many tiles do not come, as while the map cannot be reached */
const mockDown = {left: 0};

jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		if (mockDown.left > 0) {
			mockDown.left--;

			return null;
		}

		const fs = jest.requireActual("fs");
		const file = `${__dirname}/../../../lib/tile-processing/tile3d/roadScan/${x}_${y}.pbf`;

		if (!fs.existsSync(file)) {
			return null;
		}

		const data = fs.readFileSync(file);

		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import '../../../../partmoor/route/route.js';
import MathUtils from "~/lib/math/MathUtils";
import type {Spot} from "~/lib/game/run";
import planRun, {PlannedRun} from "./planRun";

const at = (x: number, y: number): Spot => MathUtils.tile2degrees(54894 + x, 28055 + y, 16);

test('goes along the roads from one corner of the tile to the other', async () => {
	const plan = await planRun({from: at(0.1, 0.1), to: at(0.9, 0.9)}) as PlannedRun;

	expect(typeof plan).toBe('object');
	expect(plan.halves.length).toBe(plan.points.length - 1);
	expect(plan.halves.every(half => half >= 1.5 && half < 40)).toBe(true);
	// as the crow flies it is 0.8 of a tile each way, 550 m wide
	expect(plan.metres).toBeGreaterThan(560);
	expect(plan.metres).toBeLessThan(1400);

	const ends = [at(0.1, 0.1), at(0.9, 0.9)].map(({lat, lon}) => MathUtils.degrees2meters(lat, lon));
	expect(Math.hypot(plan.points[0][0] - ends[0].x, plan.points[0][1] - ends[0].y) / plan.scale).toBeLessThan(80);
});

test('says why there is none', async () => {
	expect(await planRun({from: at(0.5, 0.5), to: at(0.52, 0.5)})).toMatch('太近');
	expect(await planRun({from: at(0.5, 0.5), to: at(30, 0.5)})).toMatch('太遠');
});

describe('while the map does not answer', () => {
	beforeEach(() => jest.spyOn(global, 'setTimeout').mockImplementation(((run: () => void): void => run()) as unknown as typeof setTimeout));
	afterEach(() => jest.restoreAllMocks());

	test('asks again, and goes off once it does', async () => {
		mockDown.left = 12;
		expect(typeof await planRun({from: at(0.1, 0.1), to: at(0.9, 0.9)})).toBe('object');
	});

	test('says that it is the map, not that there is no road', async () => {
		expect(await planRun({from: at(0.5, 0.5), to: at(3, 0.5)})).toMatch('抓不到那裡的地圖');
	});
});
