import {readFileSync} from 'fs';
import {join} from 'path';
import ModelLibrary from "~/app/world/ModelLibrary";

// webpack gives JSON a default export, the tests' compiler does not
jest.mock('~/resources/models.json', () => ({default: jest.requireActual('~/resources/models.json')}));
jest.mock('~/resources/houseParts.json', () => ({default: {}}));
jest.mock('~/resources/libraryTextures.json', () => ({default: {files: {}}}));

const bundled = join(__dirname, '../../resources/models/traffic_light.glb');

/** Answers for the library: `lists` by commit, every file is the bundled traffic light */
function serve(lists: Record<string, Record<string, string>>): string[] {
	const asked: string[] = [];

	global.fetch = <any>(async (url: string) => {
		asked.push(url);

		const list = url.match(/\/r\/(\w+)\.json$/);

		if (list && !lists[list[1]]) {
			return {ok: false, status: 404};
		}

		return {
			ok: true,
			json: async () => list ? {files: lists[list[1]]} : {ref: 'a'.repeat(40)},
			arrayBuffer: async () => new Uint8Array(readFileSync(bundled)).buffer
		};
	});

	return asked;
}

describe('ModelLibrary', () => {
	const {path: file, local, ref} = jest.requireActual('~/resources/models.json').models.trafficLight;

	afterEach(() => {
		delete global.fetch;
	});

	test('a file younger than the pinned commit is bundled when its own list is not there, and comes from R2 when it is', async () => {
		const offline = serve({['a'.repeat(40)]: {}});

		ModelLibrary.connect();
		await ModelLibrary.loadModel('trafficLight');
		expect(offline[offline.length - 1]).toBe(local);

		const asked = serve({['a'.repeat(40)]: {}, [ref]: {[file]: 'abc.glb'}});

		await ModelLibrary.loadModel('trafficLight');
		expect(asked).toEqual([`https://models.jovenven.com/r/${ref}.json`, 'https://models.jovenven.com/o/abc.glb']);
	});
});
