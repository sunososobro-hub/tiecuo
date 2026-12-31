// Nobody walks through a wall (#789), see `wallWalkCases.ts`. The living and the dead take their whole step at once: `createWorld` walks a
// long one in pieces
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
import testWallWalk, {Long} from "./wallWalkCases";

testWallWalk('long', Long);
