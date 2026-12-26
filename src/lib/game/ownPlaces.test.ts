jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: jest.fn(),
	getOwnMapInfo: async (): Promise<object> => ({})
}));

import Pbf from "pbf";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {readShopSites} from "./ownPlaces";

const proto = require("../tile-processing/vector/providers/pbf/vector_tile.js").Tile;
const answer = fetchVectorTile as unknown as jest.Mock;

function createTile(): ArrayBuffer {
	const pbf = new Pbf();
	const layer = (name: string, key: string, value: string): object => ({
		version: 2, name, extent: 4096, keys: ["osmId", "osmType", key], values: [{sint_value: 5}, {sint_value: 0}, {string_value: value}],
		features: [{id: 0, type: 1, tags: [0, 0, 1, 1, 2, 2], geometry: [9, 200, 200]}]
	});

	proto.write({layers: [layer("supply", "shop", "convenience"), layer("shops", "amenity", "bank")]}, pbf);

	const data = pbf.finish();

	return <ArrayBuffer>data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
}

test("an answer that did not come is asked for again, and is not taken for a place without shops", async () => {
	answer.mockResolvedValueOnce(null);
	await expect(readShopSites(24.9, 121.1)).rejects.toThrow();

	answer.mockResolvedValue(createTile());
	// one number of the map, but two things on it would be two places: here the last layer wins
	expect((await readShopSites(24.9, 121.1)).sites.map(site => site.kind)).toEqual(["bank"]);

	// kept from now on
	const asked = answer.mock.calls.length;
	await readShopSites(24.9, 121.1);
	expect(answer.mock.calls.length).toBe(asked);
});
