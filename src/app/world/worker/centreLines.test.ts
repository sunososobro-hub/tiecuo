// Where the double yellow lines of real tiles are (#1442). The tiles are those of roadScan.test.ts, © OpenStreetMap contributors (ODbL)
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

import {isOnRoad, unpackRoads} from "~/lib/game/traffic";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {getGameParams} from "./gameHooks";

test.each([['Yangmei', 54821, 28082], ['Taipei', 54894, 28055]])('%s: all of them are on the roads cars take, and not across a junction', async (_, x, y) => {
	const provider = new Tile3DFromVectorProvider({
		overpassEndpoint: '', heightPromise: async (at): Promise<Float64Array> => new Float64Array(at.length / 2), ...getGameParams(false)
	});
	const {roads, centreLines, projected} = await provider.getCollection({x, y, zoom: 16});
	const mapped = unpackRoads(roads);
	const middles = Array.from({length: centreLines.length / 4}, (_, i): [number, number] => [
		(centreLines[i * 4] + centreLines[i * 4 + 2]) / 2, (centreLines[i * 4 + 1] + centreLines[i * 4 + 3]) / 2
	]);

	expect(middles.length).toBeGreaterThan(10);
	expect(middles.filter(([px, pz]) => !isOnRoad(mapped, px, pz))).toEqual([]);

	// nothing of a junction lies over one
	const areas = projected.filter(({zIndex}) => zIndex === ZIndexMap.AsphaltArea);
	const covered = middles.filter(([px, pz]) => areas.some(({positionBuffer: at}) => {
		for (let i = 0; i < at.length; i += 9) {
			const side = (a: number, b: number): number => (at[b] - at[a]) * (pz - at[a + 2]) - (at[b + 2] - at[a + 2]) * (px - at[a]);
			const sides = [side(i, i + 3), side(i + 3, i + 6), side(i + 6, i)];

			if (sides.every(one => one > 0.5) || sides.every(one => one < -0.5)) {
				return true;
			}
		}

		return false;
	}));

	expect(areas.length).toBeGreaterThan(0);
	expect(covered.length / middles.length).toBeLessThan(0.02);
}, 60000);
