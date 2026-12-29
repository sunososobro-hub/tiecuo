import type KeptSource from "~/lib/tile-processing/vector/providers/KeptSource";

const mockGetBytes = jest.fn();

jest.mock('pmtiles', () => ({FetchSource: jest.fn(() => ({getBytes: mockGetBytes}))}));

const kept: Map<string, ArrayBuffer> = new Map();
const store = {
	match: jest.fn(async (key: string) => kept.has(key) ? {arrayBuffer: async (): Promise<ArrayBuffer> => kept.get(key).slice(0)} : undefined),
	put: jest.fn(async (key: string, {data}: {data: ArrayBuffer}) => {
		kept.set(key, data);
	}),
	keys: jest.fn(async (): Promise<string[]> => Array.from(kept.keys())),
	delete: jest.fn(async (key: string) => kept.delete(key))
};
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
let lib: typeof import('./KeptSource');
let source: KeptSource;

beforeEach(async () => {
	jest.resetModules();
	kept.clear();
	mockGetBytes.mockReset().mockImplementation(async (offset: number) => ({data: new Uint8Array([offset % 256]).buffer}));
	store.put.mockClear();
	(global as any).Response = class {
		public constructor(public readonly data: ArrayBuffer) {}
	};
	(global as any).caches = {open: async (): Promise<typeof store> => store};
	lib = await import('./KeptSource');
	source = new lib.default('https://map.test/t/a.pmtiles');
});

const read = async (offset: number, from: KeptSource = source): Promise<number> => new Uint8Array((await from.getBytes(offset, 9)).data)[0];

test('a piece is downloaded once, also for the next page', async () => {
	expect(await read(7)).toBe(7);
	await settle();
	expect(await read(7)).toBe(7);
	expect(await read(7, new lib.default('https://map.test/t/a.pmtiles'))).toBe(7);
	expect(mockGetBytes).toHaveBeenCalledTimes(1);
});

test('another file and another piece are not mixed up', async () => {
	await read(7);
	await settle();
	await read(8);
	await read(7, new lib.default('https://map.test/t/b.pmtiles'));
	expect(mockGetBytes).toHaveBeenCalledTimes(3);
});

test('an error of the server is passed on and not kept', async () => {
	mockGetBytes.mockRejectedValueOnce(new Error('Bad response code: 429'));
	await expect(read(7)).rejects.toThrow('429');
	await settle();
	expect(kept.size).toBe(0);
	expect(await read(7)).toBe(7);
});

test('the oldest go when there are too many', async () => {
	for (let i = 0; i < lib.MaxKept + lib.CountEvery; i++) {
		await read(i);
	}

	await settle();
	expect(kept.size).toBe(lib.MaxKept - lib.DropAtOnce);
	expect(kept.has('https://map.test/t/a.pmtiles?piece=0-9')).toBe(false);
});

test('without a store, or with a full one, the map loads as before', async () => {
	store.put.mockRejectedValueOnce(new Error('QuotaExceededError'));
	await read(1);
	await settle();
	await read(2);
	await settle();
	expect(store.put).toHaveBeenCalledTimes(1);

	jest.resetModules();
	delete (global as any).caches;
	const bare = new (await import('./KeptSource')).default('https://map.test/t/a.pmtiles');
	expect(await read(3, bare)).toBe(3);
});
