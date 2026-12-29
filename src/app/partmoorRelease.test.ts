import {choosePartmoor, complete, fetchRelease, PartmoorBundle, pickRelease, Pin} from './partmoorRelease';

const local: PartmoorBundle = {parts: {a: 'old', b: 'older'}, draw: (): number => 1, data: {}};
const online: PartmoorBundle = {parts: {a: 'new', b: 'new'}, draw: (): number => 2, data: {}};
const sha = 'a'.repeat(40);
const response = (body: unknown, ok = true): Response => ({ok, status: ok ? 200 : 404,
	json: async (): Promise<unknown> => body, text: async (): Promise<string> => String(body)} as Response);

test('game pin, then default, then fixed reviewed pin; never use arbitrary URL', () => {
	expect(pickRelease({tiecuo: sha, default: 'b'.repeat(40)})).toBe(sha);
	expect(pickRelease({default: sha})).toBe(sha);
	expect(pickRelease({tiecuo: 'https://other.example/code', default: sha})).toBe(Pin);
	expect(pickRelease(null)).toBe(Pin);
});

test('one release for the whole map; no missing or mixed versions', () => {
	expect(complete(local, online)).toBe(true);
	expect(complete(local, {...online, parts: {a: 'new'}})).toBe(false);
	expect(complete(local, {...online, parts: {a: 'new', b: 'old'}})).toBe(false);
	expect(complete(local, {...online, draw: 2})).toBe(false);
});

const combined = (version: string): string => 'https://cdn.jsdelivr.net/combine/' +
	['a', 'b'].map(name => 'gh/sunososobro-hub/partmoor@' + version + '/dist/' + name + '.js').join(',');

test('manifest and cached release fetched concurrently, one immutable request per release', async () => {
	const request = jest.fn(async (url: string): Promise<Response> =>
		response(url.includes('versions.json') ? {tiecuo: sha} : url));
	const result = await fetchRelease(local, request as unknown as typeof fetch, new AbortController().signal, sha);
	expect(result).toEqual({version: sha, sources: [combined(sha)]});
	expect(request.mock.calls.map(call => call[0])).toEqual([combined(sha), expect.stringContaining('versions.json')]);
});

test('a new manifest pin replaces the prefetched release, including rollback to built-in pin', async () => {
	const request = jest.fn(async (url: string): Promise<Response> =>
		response(url.includes('versions.json') ? {tiecuo: sha} : url));
	expect(await fetchRelease(local, request as unknown as typeof fetch, new AbortController().signal))
		.toEqual({version: sha, sources: [combined(sha)]});
	expect(request.mock.calls.map(call => call[0])).toEqual([combined(Pin), expect.stringContaining('versions.json'), combined(sha)]);
	const reset = (async (url: string): Promise<Response> =>
		response(url.includes('versions.json') ? {default: null} : url)) as typeof fetch;
	expect(await fetchRelease(local, reset, new AbortController().signal, sha))
		.toEqual({version: Pin, sources: [combined(Pin)]});
});

test('manifest timeout still uses last validated release; immutable code request uses HTTP cache', async () => {
	const request = jest.fn((url: string, _options: RequestInit): Promise<Response> =>
		url.includes('versions.json') ? new Promise(() => undefined) : Promise.resolve(response(url)));
	expect(await fetchRelease(local, request as unknown as typeof fetch, new AbortController().signal, sha, 10))
		.toEqual({version: sha, sources: [combined(sha)]});
	expect(request.mock.calls[0][1].cache).toBe('force-cache');
	expect(request.mock.calls[1][1].signal.aborted).toBe(true);
});

test('online preferred; any failed file or missing export means whole local bundle', async () => {
	const good = (async (): Promise<Response> => response({tiecuo: sha})) as typeof fetch;
	const evaluate = jest.fn(async (): Promise<PartmoorBundle> => online);
	expect(await choosePartmoor(local, good, evaluate)).toEqual({bundle: online, source: sha});
	const bad = (async (url: string): Promise<Response> => response({tiecuo: sha}, !url.endsWith('/b.js'))) as typeof fetch;
	evaluate.mockClear();
	expect(await choosePartmoor(local, bad, evaluate)).toEqual({bundle: local, source: 'local'});
	expect(evaluate).not.toHaveBeenCalled();
	expect(await choosePartmoor(local, good, async () => ({parts: {a: 'new'}}))).toEqual({bundle: local, source: 'local'});
});

test('slow network or evaluation cannot hold up entry or replace the fallback later', async () => {
	const slow = (() => new Promise<Response>(() => undefined)) as typeof fetch;
	const evaluate = jest.fn(async (): Promise<PartmoorBundle> => online);
	expect(await choosePartmoor(local, slow, evaluate, 10)).toEqual({bundle: local, source: 'local'});
	expect(evaluate).not.toHaveBeenCalled();
	const good = (async (): Promise<Response> => response({tiecuo: sha})) as typeof fetch;
	expect(await choosePartmoor(local, good, () => new Promise(resolve => setTimeout(() => resolve(online), 30)), 10))
		.toEqual({bundle: local, source: 'local'});
});

test('all map side-effect imports are preloaded before the app evaluates', () => {
	const fs = require('fs') as typeof import('fs');
	const path = require('path') as typeof import('path');
	const localFile = path.resolve('src/app/partmoorLocal.ts');
	const imports = (file: string): string[] => [...fs.readFileSync(file, 'utf8').matchAll(/import\s+['"]([^'"]*\/partmoor\/[^'"]+\.js)['"]/g)]
		.map(match => match[1].startsWith('~/') ? path.resolve('src', match[1].slice(2)) : path.resolve(path.dirname(file), match[1]));
	const preload = new Set(imports(localFile));
	const scan = (dir: string): string[] => fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
		const file = path.join(dir, entry.name);
		if (entry.isDirectory()) return scan(file);
		if (!/\.tsx?$/.test(file) || /\.test\.ts$/.test(file)) return [];
		return imports(file);
	});
	expect([...new Set([...scan('src/app'), ...scan('src/lib')])].filter(file => !preload.has(file))).toEqual([]);
});

test('an old release without alpine APIs cannot replace the vendored ground part', () => {
	const fallback: PartmoorBundle = {parts: {ground: 'new'}, groundAlpine: (): number => 1, groundAlpineShare: (): number => 1};
	const outdated: PartmoorBundle = {parts: {ground: 'old'}, groundNodes: (): number => 1};

	expect(complete(fallback, outdated)).toBe(false);
	expect(complete(fallback, {...fallback, parts: {ground: 'new'}})).toBe(true);
});

test('soil uses the online ground API or keeps the complete local release', async () => {
	const fallback: PartmoorBundle = {parts: {ground: 'local'}, groundSoil: (): number => 1};
	const request = (async (): Promise<Response> => response({tiecuo: sha})) as typeof fetch;
	const current = {parts: {ground: 'remote'}, groundSoil: (): number => 2};
	const old = {parts: {ground: 'remote'}, groundAlpine: (): number => 3};

	expect(await choosePartmoor(fallback, request, async () => current)).toEqual({bundle: current, source: sha});
	expect(await choosePartmoor(fallback, request, async () => old)).toEqual({bundle: fallback, source: 'local'});
});
