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
	expect(requests.some(url => url.includes('streets.gl'))).toBe(false);
});

test('takes a tile that is not in our map from Streets GL', async () => {
	mockGetZxy.mockResolvedValue(undefined);

	expect(first(await load(5, 6, 16))).toBe(2);
	expect(requests).toContain('https://tiles.streets.gl/vector/16/5/6');
});

test('goes on with Streets GL when our map is down, without asking for it again for every tile', async () => {
	isOwnMapUp = false;

	expect(first(await load(5, 6, 16))).toBe(2);
	expect(first(await load(6, 6, 16))).toBe(2);
	expect(requests.filter(url => url.endsWith('/v/map.json'))).toHaveLength(1);
});
