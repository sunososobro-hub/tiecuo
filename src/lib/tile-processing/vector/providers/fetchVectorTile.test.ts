import fetchVectorTile, {getOwnMapInfo} from "./fetchVectorTile";
import {setMapmoor} from "~/lib/mapmoor";
import Config from "~/app/Config";
import {FujiSummit} from "./fuji";

// How a tile is read is tested in mapmoor. Here: what the game tells it
const mockFetch = jest.fn(async (): Promise<ArrayBuffer> => null);
const mockInfo = jest.fn(async (): Promise<unknown> => ({file: 't/a.pmtiles'}));
const create = jest.fn((_options: any) => ({fetchVectorTile: mockFetch, getOwnMapInfo: mockInfo}));

test('asks mapmoor with our files, and with the store the players have', async () => {
	setMapmoor({createVectorTileSource: create} as any);

	await fetchVectorTile(5, 6, 16);
	await getOwnMapInfo();

	expect(create).toHaveBeenCalledTimes(1);
	expect(mockFetch).toHaveBeenCalledWith(5, 6, 16);

	const {endpoint, cacheName, smallMapFile} = create.mock.calls[0][0];
	const x = Math.floor((FujiSummit.lon + 180) / 360 * 65536);
	const y = Math.floor((1 - Math.asinh(Math.tan(FujiSummit.lat * Math.PI / 180)) / Math.PI) / 2 * 65536);

	expect({endpoint, cacheName}).toEqual({endpoint: Config.OwnMapEndpoint, cacheName: 'tiecuo-map'});
	expect(smallMapFile(x, y, 16)).toBe(Config.FujiMapFile);
	expect(smallMapFile(5, 6, 16)).toBeNull();
});
