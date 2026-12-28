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

test('all online parts fetched from the same pinned commit', async () => {
	const request = jest.fn(async (url: string): Promise<Response> =>
		response(url.includes('versions.json') ? {tiecuo: sha} : url));
	const result = await fetchRelease(local, request as unknown as typeof fetch, new AbortController().signal);
	expect(result.version).toBe(sha);
	expect(result.sources).toEqual(['a', 'b'].map(name => 'https://cdn.jsdelivr.net/gh/sunososobro-hub/partmoor@' + sha + '/dist/' + name + '.js'));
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
