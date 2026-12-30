import {readFileSync} from 'fs';
import {join} from 'path';

// The Node test environment has no deployed URL. Exercise the real host policy with an explicit host.
let mockHostname = 'dev.tiecuo.pages.dev';
jest.mock('~/app/world/libraryVersion', () => ({
	libraryIsPinned: (): boolean => jest.requireActual('~/app/world/libraryVersion').libraryIsPinned(mockHostname)
}));

// webpack gives JSON a default export, the tests' compiler does not
jest.mock('~/resources/models.json', () => ({default: jest.requireActual('~/resources/models.json')}));
jest.mock('~/resources/houseParts.json', () => ({default: {}}));
jest.mock('~/resources/libraryTextures.json', () => ({default: {files: {'/textures/a.webp': 'base/a.webp'}}}));
jest.mock('~/resources/modelSlots.json', () => ({default: {models: {
	thing: 'styles/b.bin', trafficLight: 'x.glb', car: 'styles/car.glb', lamp: jest.requireActual('~/resources/models.json').models.streetLamp.path,
	palm: 'styles/palm.glb', palmFar: 'styles/palm_far.glb'
}}}));
jest.mock('~/resources/assetSlots.json', () => ({default: {assets: {wall: 'base/a.webp'}}}));
jest.mock('~/resources/libraryFiles.json', () => ({default: {
	'styles/b.bin': '/library/b.bin', 'styles/car.glb': '/library/car.glb', 'styles/car_far.glb': '/library/car_far.glb', 'styles/palm_far.glb': '/library/palm_far.glb'
}}));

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
		mockHostname = 'dev.tiecuo.pages.dev';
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
			'/config.json': {models: {}, assets: {wall: {file: 'base/new.webp', zh: '牆'}}}
		});

		library.connect();

		expect(await library.getTextureURLs('/textures/a.webp')).toEqual([`${URL}o/4.webp`, `${URL}o/3.webp`, '/textures/a.webp']);
	});

	it('takes everything from the newest list', async () => {
		const asked = serve({'v/main.json': {files: {[file]: '1.glb', 'styles/b.bin': '2.bin', 'base/a.webp': '3.webp'}}});

		library.connect();
		await library.loadModel('trafficLight');
		await library.loadRemote('styles/b.bin');

		expect(asked).toEqual([`${URL}v/main.json`, '/config.json', `${URL}o/1.glb`, `${URL}o/2.bin`]);
		expect(await library.getTextureURLs('/textures/a.webp')).toEqual([`${URL}o/3.webp`, '/textures/a.webp']);
		expect(errors).not.toHaveBeenCalled();
	});

	it.each(['tiecuo.pages.dev', 'tin.jovenven.com'])('uses only the release list on %s', async host => {
		mockHostname = host;
		jest.resetModules();
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		library = require('~/app/world/ModelLibrary').default;

		const asked = serve({
			'v/main.json': {ref: 'b'.repeat(40), files: {[file]: 'new.glb'}},
			'v/tiecuo/version.json': {ref: Ref},
			[`r/${Ref}.json`]: {files: {[file]: 'release.glb'}}
		});

		library.connect();
		await library.loadModel('trafficLight');
		expect(asked).toContain(`${URL}v/tiecuo/version.json`);
		expect(asked).toContain(`${URL}r/${Ref}.json`);
		expect(asked).toContain(`${URL}o/release.glb`);
		expect(await library.fetchNewest()).toEqual({ref: Ref});
		expect(asked).not.toContain(`${URL}v/main.json`);
		expect(asked).not.toContain(`${URL}o/new.glb`);
	});

	it('does not fall forward to the newest list when the release pointer is unavailable', async () => {
		mockHostname = 'tin.jovenven.com';
		jest.resetModules();
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		library = require('~/app/world/ModelLibrary').default;

		const asked = serve({'v/main.json': {files: {[file]: 'new.glb'}}});
		library.connect();
		await library.loadModel('trafficLight');
		expect(asked).toContain(local);
		expect(asked).not.toContain(`${URL}v/main.json`);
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
			'/config.json': {models: {thing: 'styles/new.bin'}}
		});

		library.connect();
		await library.loadRemote('styles/b.bin');

		expect(swapped[swapped.length - 1]).toBe(`${URL}o/new.bin`);
	});

	it('swaps the mid and far copies along with their model (#348)', async () => {
		const lamp = jest.requireActual('~/resources/models.json').models.streetLamp.path;
		const lampMid = lamp.replace('.glb', '_mid.glb');
		const old = {
			'styles/car.glb': 'car.glb', 'styles/car_mid.glb': 'car_mid.glb', 'styles/car_far.glb': 'car_far.glb',
			[lamp]: 'lamp.glb', [lampMid]: 'lamp_mid.glb', 'styles/palm.glb': 'palm.glb', 'styles/palm_far.glb': 'palm_far.glb'
		};
		const start = async (models: Record<string, string>, files: Record<string, string>): Promise<() => string> => {
			jest.resetModules();
			// eslint-disable-next-line @typescript-eslint/no-var-requires
			library = require('~/app/world/ModelLibrary').default;

			const asked = serve({'v/main.json': {files: {...old, ...files}}, '/config.json': {models}});

			library.connect();
			await library.ready;

			return () => asked[asked.length - 1].replace(`${URL}o/`, '');
		};

		// nothing swapped: as always
		let last = await start({car: 'styles/car.glb', lamp}, {});

		await library.loadRemote('styles/car_far.glb');
		expect(last()).toBe('car_far.glb');
		await library.loadModel('streetLamp', 'mid');
		expect(last()).toBe('lamp_mid.glb');
		await library.loadModel('streetLamp', 'far');
		expect(last()).toBe('lamp.glb');

		// the new models have copies of their own
		last = await start({car: 'new/van.glb', lamp: 'new/post.glb'}, {
			'new/van.glb': 'van.glb', 'new/van_mid.glb': 'van_mid.glb', 'new/van_far.glb': 'van_far.glb',
			'new/post.glb': 'post.glb', 'new/post_mid.glb': 'post_mid.glb'
		});

		for (const [path, file] of [['car', 'van'], ['car_mid', 'van_mid'], ['car_far', 'van_far']]) {
			await library.loadRemote(`styles/${path}.glb`, true);
			expect(last()).toBe(`${file}.glb`);
		}

		await library.loadModel('streetLamp', 'mid');
		expect(last()).toBe('post_mid.glb');

		// the new models have none: the new one itself, never the old one's copy
		last = await start({car: 'new/van.glb', lamp: 'new/post.glb', palm: 'new/van.glb'}, {'new/van.glb': 'van.glb', 'new/post.glb': 'post.glb'});

		for (const path of ['styles/car_mid.glb', 'styles/car_far.glb']) {
			await library.loadRemote(path, true);
			expect(last()).toBe('van.glb');
		}

		await library.loadModel('streetLamp', 'mid');
		expect(last()).toBe('post.glb');

		// a copy with a code name of its own is swapped by that name only
		await library.loadRemote('styles/palm_far.glb');
		expect(last()).toBe('palm_far.glb');
		expect(errors).not.toHaveBeenCalled();
	});

	it('takes size and sockets from the swapped model entry', async () => {
		serve({
			'v/main.json': {files: {'y.glb': 'y.glb'}},
			'/config.json': {models: {trafficLight: {path: 'y.glb', min: [-1, 0, -1], max: [1, 5, 1], sockets: {top: [[0, 5, 0, 0]]}}}}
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
			'/config.json': {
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
