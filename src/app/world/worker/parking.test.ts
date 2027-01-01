// Cars in the bays of the parking lots of real tiles (#1324). The tiles are those of roadScan.test.ts, © OpenStreetMap contributors (ODbL)
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const fs = jest.requireActual("fs");
		const file = `${__dirname}/../../../lib/tile-processing/tile3d/roadScan/${x}_${y}.pbf`;

		if (!fs.existsSync(file)) {
			return null;
		}

		const data = fs.readFileSync(file);

		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import {createParked} from "~/lib/game/parking";
import {isOverlapping} from "~/lib/game/footprint";
import {getFootprint, isOnRoad, place, unpackRoads} from "~/lib/game/traffic";
import {applyTuning} from "~/lib/game/tuning";
import MathUtils from "~/lib/math/MathUtils";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {getGameParams} from "./gameHooks";

beforeAll(() => applyTuning({traffic: {parkedShare: 1}}));
afterAll(() => applyTuning({}));

test.each([
	['Douliu, one lot with a road round it', 54735, 28238, 135], ['Yangmei, the test area', 54821, 28082, 129],
	['Luzhou, among rows of houses', 54882, 28049, 198], ['Taipei', 54894, 28055, 29]
])('%s', async (_, x, y, count) => {
	const scale = MathUtils.getMercatorScaleFactorForTile(x, y, 16);
	const provider = new Tile3DFromVectorProvider({
		overpassEndpoint: '', heightPromise: async (at): Promise<Float64Array> => new Float64Array(at.length / 2), ...getGameParams(false)
	});
	const {roads, parking} = await provider.getCollection({x, y, zoom: 16});
	const mapped = unpackRoads(roads);
	const cars = createParked(parking, 0, 0, scale).map(lane => getFootprint(lane.vehicles[0], place(lane, lane.vehicles[0], scale, true)));

	expect(cars.length).toBeGreaterThan(count * 0.8);
	expect(cars.length).toBeLessThan(count * 1.2);
	expect(cars.filter((car, i) => cars.slice(i + 1).some(other => isOverlapping(car, other, scale)))).toEqual([]);
	expect(cars.filter(car => [-1, 1].some(end => isOnRoad(
		mapped, car.x + Math.sin(car.heading) * end * car.length / 2 * scale, car.z + Math.cos(car.heading) * end * car.length / 2 * scale
	)))).toEqual([]);
}, 60000);
