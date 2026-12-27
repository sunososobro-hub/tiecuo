import {readFileSync} from 'fs';
import {join} from 'path';

// webpack gives JSON a default export, the tests' compiler does not
jest.mock('~/resources/models.json', () => ({default: jest.requireActual('~/resources/models.json')}));
jest.mock('~/resources/houseParts.json', () => ({default: {}}));
jest.mock('~/resources/libraryTextures.json', () => ({default: {files: {'/textures/a.webp': 'base/a.webp'}}}));
jest.mock('~/resources/modelSlots.json', () => ({default: {models: {thing: 'styles/b.bin', trafficLight: 'x.glb'}}}));
jest.mock('~/resources/assetSlots.json', () => ({default: {assets: {wall: 'base/a.webp'}}}));
jest.mock('~/resources/libraryFiles.json', () => ({default: {'styles/b.bin': '/library/b.bin'}}));

const URL = 'https://models.jovenven.com/';
const Ref = 'a'.repeat(40);
const {path: file, local} = jest.requireActual('~/resources/models.json').models.trafficLight;
const bundled = join(__dirname, '../../resources/models/traffic_light.glb');

/** Answers with the lists, by their address; every other file is the bundled traffic light */
function serve(lists: Record<string, any>): string[] {
	const asked: string[] = [];

	global.fetch = <any>(async (url: string) => {
		asked.push(url);

		const list = lists[url.replace(URL, '')];

		return {
			ok: !!list || !url.endsWith('.json'),
			status: 404,
			json: async () => list,
			arrayBuffer: async () => new Uint8Array(readFileSync(bundled)).buffer
		};
	});

	return asked;
}

describe('ModelLibrary', () => {
	let library: typeof import('~/app/world/ModelLibrary').default;
	let errors: jest.SpyInstance;

	beforeEach(() => {
		jest.resetModules();
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		library = require('~/app/world/ModelLibrary').default;
		errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		delete global.fetch;
		errors.mockRestore();
	});

	it('swaps a texture by its code (#467)', async () => {
		serve({
			'v/main.json': {files: {'base/a.webp': '3.webp', 'base/new.webp': '4.webp'}},
			'v/tiecuo/config.json': {models: {}, assets: {wall: {file: 'base/new.webp', zh: '牆'}}}
		});

		library.connect();

		expect(await library.getTextureURLs('/textures/a.webp')).toEqual([`${URL}o/4.webp`, `${URL}o/3.webp`, '/textures/a.webp']);
	});

	it('takes everything from the newest list', async () => {
		const asked = serve({'v/main.json': {files: {[file]: '1.glb', 'styles/b.bin': '2.bin', 'base/a.webp': '3.webp'}}});

		library.connect();
		await library.loadModel('trafficLight');
		await library.loadRemote('styles/b.bin');

		expect(asked).toEqual([`${URL}v/main.json`, `${URL}v/tiecuo/config.json`, `${URL}o/1.glb`, `${URL}o/2.bin`]);
		expect(await library.getTextureURLs('/textures/a.webp')).toEqual([`${URL}o/3.webp`, '/textures/a.webp']);
		expect(errors).not.toHaveBeenCalled();
	});

	it('says so when a file is not in the list, and uses the bundled copy', async () => {
		const asked = serve({'v/main.json': {files: {other: '1.glb'}}});

		library.connect();
		await library.loadModel('trafficLight');
		await library.loadModel('trafficLight');
		await library.loadRemote('styles/b.bin');
		await library.loadRemote(file);

		expect(asked.slice(2)).toEqual([local, local, '/library/b.bin', local]);
		expect(errors.mock.calls.map(([text]) => text)).toEqual([
			`Not in the model library, using the bundled copy: ${file}`,
			'Not in the model library, using the bundled copy: styles/b.bin'
		]);
	});

	it('falls back to the pinned version, then to the bundled copies', async () => {
		const pinned = serve({'v/tiecuo/version.json': {ref: Ref}, [`r/${Ref}.json`]: {files: {[file]: '1.glb'}}});

		library.connect();
		await library.loadModel('trafficLight');
		expect(pinned[pinned.length - 1]).toBe(`${URL}o/1.glb`);

		jest.resetModules();
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		library = require('~/app/world/ModelLibrary').default;

		const down = serve({});

		library.connect();
		await library.loadModel('trafficLight');
		expect(down[down.length - 1]).toBe(local);
		expect(errors).toHaveBeenCalled();
	});

	it('uses the file the list on R2 swaps in, and the usual one when that file is not there', async () => {
		const swapped = serve({
			'v/main.json': {files: {'styles/b.bin': 'old.bin', 'styles/new.bin': 'new.bin'}},
			'v/tiecuo/config.json': {models: {thing: 'styles/new.bin'}}
		});

		library.connect();
		await library.loadRemote('styles/b.bin');

		expect(swapped[swapped.length - 1]).toBe(`${URL}o/new.bin`);
	});

	it('takes size and sockets from the swapped model entry', async () => {
		serve({
			'v/main.json': {files: {'y.glb': 'y.glb'}},
			'v/tiecuo/config.json': {models: {trafficLight: {path: 'y.glb', min: [-1, 0, -1], max: [1, 5, 1], sockets: {top: [[0, 5, 0, 0]]}}}}
		});

		library.connect();
		await library.ready;

		const box = library.getBoundingBox('trafficLight');
		expect([box.min.x, box.max.y]).toEqual([-1, 5]);
		expect(library.getSockets('trafficLight')).toEqual({top: [[0, 5, 0, 0]]});
	});

	it('swaps a sound by its code, and ignores the names and groups beside it', async () => {
		const swapped = serve({
			'v/main.json': {files: {'base/sfx/fight/fight_shot.wav': 'old.wav', 'base/sfx/new.wav': 'new.wav'}},
			'v/tiecuo/config.json': {
				models: {thing: 'styles/b.bin'},
				groups: ['音效'],
				info: {thing: {zh: '東西', group: '其他', sub: '其他'}},
				sounds: {fight_shot: {file: 'base/sfx/new.wav', zh: '手槍', group: '音效', sub: '槍'}}
			}
		});

		library.connect();
		await library.loadRemote('base/sfx/fight/fight_shot.wav', true);

		expect(swapped[swapped.length - 1]).toBe(`${URL}o/new.wav`);
	});
});
