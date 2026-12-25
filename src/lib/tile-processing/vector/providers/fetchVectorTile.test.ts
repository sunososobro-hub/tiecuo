import type fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";

const mockGetZxy = jest.fn();

jest.mock('pmtiles', () => ({
	FetchSource: jest.fn(),
	PMTiles: jest.fn(() => ({getZxy: mockGetZxy}))
}));

const bytes = (value: number): ArrayBuffer => new Uint8Array([value]).buffer;
const first = (data: ArrayBuffer): number => new Uint8Array(data)[0];
const requests: string[] = [];
let isOwnMapUp: boolean;
let load: typeof fetchVectorTile;

beforeEach(async () => {
	jest.resetModules();
	jest.spyOn(console, 'warn').mockImplementation();
	mockGetZxy.mockReset();
	requests.length = 0;
	isOwnMapUp = true;
	(global as any).fetch = jest.fn(async (url: string) => {
		requests.push(url);

		if (url.endsWith('/v/map.json')) {
			return {ok: isOwnMapUp, status: isOwnMapUp ? 200 : 500, json: async (): Promise<unknown> => ({file: 't/a.pmtiles', area: 'yangmei', timestamp: ''})};
		}

		return {ok: true, status: 200, arrayBuffer: async (): Promise<ArrayBuffer> => bytes(2)};
	});
	load = (await import('./fetchVectorTile')).default;
});

test('takes the tile from our own map', async () => {
	mockGetZxy.mockResolvedValue({data: bytes(1)});

	expect(first(await load(5, 6, 16))).toBe(1);
	expect(mockGetZxy).toHaveBeenCalledWith(16, 5, 6);
	expect(requests.every(url => url.endsWith('/v/map.json'))).toBe(true);
});

test('a tile that is not in our map is blank, with no other server asked (#80)', async () => {
	mockGetZxy.mockResolvedValue(undefined);

	expect(await load(5, 6, 16)).toBeNull();
	expect(requests.every(url => url.endsWith('/v/map.json'))).toBe(true);
});

test('when our map is down tiles are blank, without asking for it again for every tile', async () => {
	isOwnMapUp = false;

	expect(await load(5, 6, 16)).toBeNull();
	expect(await load(6, 6, 16)).toBeNull();
	expect(requests.filter(url => url.endsWith('/v/map.json'))).toHaveLength(1);
});
