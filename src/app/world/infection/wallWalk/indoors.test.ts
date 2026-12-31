// Indoors (#821), see `indoorsCases.ts`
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

import {jest} from "@jest/globals";
import testIndoors from "./indoorsCases";

testIndoors([['54921_28023', 'fishing village, Yehliu'], ['54949_28043', 'hill town, Jiufen']]);
