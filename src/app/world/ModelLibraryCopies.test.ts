import {existsSync, readFileSync} from 'fs';

jest.mock('~/app/world/libraryVersion', () => ({libraryIsPinned: (): boolean => false}));
// webpack gives JSON a default export, the tests' compiler does not
jest.mock('~/resources/models.json', () => ({default: jest.requireActual('~/resources/models.json')}));
jest.mock('~/resources/houseParts.json', () => ({default: jest.requireActual('~/resources/houseParts.json')}));
jest.mock('~/resources/libraryTextures.json', () => ({default: jest.requireActual('~/resources/libraryTextures.json')}));
jest.mock('~/resources/modelSlots.json', () => ({default: jest.requireActual('~/resources/modelSlots.json')}));
jest.mock('~/resources/assetSlots.json', () => ({default: jest.requireActual('~/resources/assetSlots.json')}));
jest.mock('~/resources/libraryFiles.json', () => ({default: jest.requireActual('~/resources/libraryFiles.json')}));

const Models: Record<string, {path: string; local: string}> = jest.requireActual('~/resources/models.json').models;
const Copies: Record<string, string> = {
	...jest.requireActual('~/resources/libraryFiles.json'),
	...Object.fromEntries(Object.values(Models).map(({path, local}) => [path, local]))
};
const {files}: {files: Record<string, string>} = JSON.parse(readFileSync('tools/library-list.json', 'utf8'));

/** Every address tried for each model in each level, when none of them works */
async function triedWith(list: Record<string, string>): Promise<Record<string, string[]>> {
	const asked: string[] = [];

	jest.resetModules();
	global.fetch = <any>(async (url: string) => {
		asked.push(url);

		return {ok: !!list && url.endsWith('v/main.json'), status: 404, json: async () => ({ref: 'x', files: list})};
	});

	// eslint-disable-next-line @typescript-eslint/no-var-requires
	const library: typeof import('~/app/world/ModelLibrary').default = require('~/app/world/ModelLibrary').default;
	const tried: Record<string, string[]> = {};

	library.connect();
	await library.ready;

	for (const name of Object.keys(Models)) {
		for (const level of ['near', 'mid', 'far'] as const) {
			asked.length = 0;
			await library.loadModel(name, level).catch(() => null);
			tried[`${name} ${level}`] = [...asked];
		}
	}

	return tried;
}

// What is far away stays simple: its bundled _mid/_far comes before the full model of the library (#1388)
it('tries the library, then the bundled copy, of the level asked for and then of the model itself', async () => {
	jest.spyOn(console, 'error').mockImplementation(() => undefined);
	jest.spyOn(console, 'warn').mockImplementation(() => undefined);

	for (const list of [files, null]) {
		const tried = await triedWith(list);

		for (const [name, {path, local}] of Object.entries(Models)) {
			for (const level of ['near', 'mid', 'far']) {
				const simple = path.replace(/\.glb$/, `_${level}.glb`);
				const online = (file: string): string => list?.[file] && `https://models.jovenven.com/o/${list[file]}`;
				const wanted = [...(level === 'near' ? [] : [online(simple), Copies[simple]]), online(path), local].filter(Boolean);

				expect([name, level, ...tried[`${name} ${level}`]]).toEqual([name, level, ...wanted]);
			}
		}
	}

	expect(Object.values(Models).every(({local}) => existsSync(`src/resources${local}`))).toBe(true);
});
