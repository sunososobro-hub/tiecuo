import {isChunkError, reloadIfStale} from './staleReload';

const gone = Object.assign(new Error('Loading chunk 12 failed.\n(error: https://x/js/12.js)'), {name: 'ChunkLoadError'});
const useStorage = (storage: unknown): void => {
	(global as any).sessionStorage = storage;
};

afterEach(() => {
	delete (global as any).sessionStorage;
});

test('a code file that is gone is told from other errors', () => {
	expect(isChunkError(gone)).toBe(true);
	expect(isChunkError(new Error('Loading CSS chunk 3 failed.'))).toBe(true);
	expect(isChunkError(new Error('WebGPU is not available'))).toBe(false);
	expect(isChunkError(null)).toBe(false);
});

test('the page loads again once in a tab, and the second time the error stays', () => {
	const kept = new Map<string, string>();
	useStorage({getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value)});
	const reload = jest.fn();

	expect(reloadIfStale(gone, reload)).toBe(true);
	expect(reloadIfStale(gone, reload)).toBe(false);
	expect(reload).toHaveBeenCalledTimes(1);
});

test('other errors, and a browser without storage, load nothing', () => {
	const reload = jest.fn();
	useStorage({getItem: (): string => null, setItem: (): void => {}});
	expect(reloadIfStale(new Error('no card'), reload)).toBe(false);
	useStorage({getItem: (): never => { throw new Error('blocked'); }});
	expect(reloadIfStale(gone, reload)).toBe(false);
	expect(reload).not.toHaveBeenCalled();
});
