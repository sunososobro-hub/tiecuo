/**
 * @jest-environment node
 */
// A slow computer must not be left with an empty map (#1498): the workers are waited for, a failure is tried again,
// the tiles that waited are made then, and if nothing helps the player is told
import * as fs from 'fs';
import {receiveMapmoor} from '../../../../mapmoor/loader.js';
import MapWorkerSystem from '~/app/systems/MapWorkerSystem';
import TileLoadingSystem from '~/app/systems/TileLoadingSystem';
import {showMapFailed, showMapSlow} from '~/app/startNotice';
import * as config from '~/resources/config.json';
import Vec2 from '~/lib/math/Vec2';

const local = fs.readFileSync('mapmoor/mapmoor.js', 'utf8');
const evaluate = async (text: string): Promise<unknown> => new Function(`${text}\nreturn Mapmoor;`)();

/** What a worker of a generation does with the code: after so many ms, well or not. Generations count from 0 */
let behaves: (generation: number) => {ms: number; works: boolean};

jest.mock('~/app/world/worker/MapWorker', () => ({
	__esModule: true,
	default: class {
		public queueLength = 0;
		public readonly asked: string[] = [];
		private generation = -1;
		private scope: EventTarget;

		public constructor() {
			this.restart();
		}

		public restart(): void {
			const {ms, works} = behaves(++this.generation);

			this.scope = new EventTarget();
			receiveMapmoor({scope: this.scope, evaluate: async text => {
				await new Promise(resolve => setTimeout(resolve, ms));

				if (!works) {
					throw new Error('broken');
				}

				return evaluate(text);
			}}).catch(() => { /* stopped, as it should be */ });
		}

		public postMessage(data: unknown, transfer: unknown[]): void {
			const scope = this.scope;
			const event = Object.assign(new Event('message'), {data, ports: transfer});

			queueMicrotask(() => scope.dispatchEvent(event));
		}

		public addEventListener(type: string, listener: EventListener): void {
			this.scope.addEventListener(type, listener);
		}

		public async requestTile(x: number, y: number): Promise<object> {
			this.asked.push(`${x},${y}`);

			return {};
		}
	}
}));
jest.mock('~/app/world/worker/mapmoorLoad', () => {
	const real = jest.requireActual('~/app/world/worker/mapmoorLoad');

	// no network here, and no blob scripts: the copy, run as it is
	return {__esModule: true, MapmoorPin: real.MapmoorPin, default: (workers: unknown): Promise<void> =>
		real.default(workers, {local, evaluate, localOnly: true})};
});
// TileLoadingSystem takes it the way webpack does
jest.mock('~/resources/config.json', () => {
	const real = jest.requireActual('~/resources/config.json');

	return {__esModule: true, ...real, default: real};
});
jest.mock('~/app/startNotice', () => ({showMapSlow: jest.fn(), showMapFailed: jest.fn()}));
jest.mock('~/app/systems/TerrainSystem', () => ({__esModule: true, default: class {}}));
jest.mock('~/app/systems/TileSystem', () => ({__esModule: true, default: class {}}));
jest.mock('~/app/world/ModelLibrary', () => ({__esModule: true, default: {tuned: Promise.resolve()}}));

const hide = jest.fn();

beforeEach(() => {
	(globalThis as {location?: unknown}).location = {search: '', href: 'http://localhost/'};
	// the types here are older than jest itself: the messages between page and workers must not be faked
	(jest.useFakeTimers as unknown as (options: object) => void)({doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance']});
	(showMapSlow as jest.Mock).mockReset().mockReturnValue(hide);
	(showMapFailed as jest.Mock).mockReset();
	hide.mockReset();
	jest.spyOn(console, 'warn').mockImplementation(() => {});
	jest.spyOn(console, 'info').mockImplementation(() => {});
	jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	jest.useRealTimers();
	jest.restoreAllMocks();
});

/** Lets the clock and the messages between page and workers go on */
async function pass(seconds: number): Promise<void> {
	for (let i = 0; i < seconds * 2; i++) {
		for (let j = 0; j < 5; j++) {
			await new Promise(resolve => setImmediate(resolve));
		}

		jest.advanceTimersByTime(500);
	}
}

/** The game's two systems, with one tile asked for at once */
function start(): {made: () => string[]; loaded: jest.Mock; isReady: () => boolean} {
	const workers = new MapWorkerSystem();

	(workers as any).systemManager = {getSystem: (): object => ({terrainHeightProvider: {}})};
	workers.postInit();

	let isReady = false;

	workers.ready.then(() => isReady = true, () => {});

	const tiles = new TileLoadingSystem();

	(tiles as any).systemManager = {getSystem: (): MapWorkerSystem => workers};

	const worker = workers.getFreeWorker() as any;
	const loaded = jest.fn();

	(tiles as any).loadTile({
		tile: new Vec2(54891, 28050), onBeforeLoad: async () => {}, onLoad: loaded, worker,
		overpassEndpoint: 'x', isTerrainHeightEnabled: false
	});

	return {made: () => worker.asked, loaded, isReady: () => isReady};
}

test('workers that answer after 15 seconds get the map code, and the tile is made', async () => {
	behaves = (): {ms: number; works: boolean} => ({ms: 15000, works: true});

	const game = start();

	await pass(14);
	expect([game.isReady(), game.made()]).toEqual([false, []]);
	await pass(3);
	expect([game.isReady(), game.made()]).toEqual([true, ['54891,28050']]);
	expect(showMapSlow).not.toHaveBeenCalled();
	expect(showMapFailed).not.toHaveBeenCalled();
});

test('a first try that fails is followed by another, and the tile that waited is made', async () => {
	behaves = (generation): {ms: number; works: boolean} => ({ms: 0, works: generation > 0});

	const game = start();

	await pass(config.mapCode.retryAfterSeconds[0] + 2);
	expect([game.isReady(), game.made()]).toEqual([true, ['54891,28050']]);
	expect(game.loaded).toHaveBeenCalledWith({});
	expect(showMapFailed).not.toHaveBeenCalled();
});

test('when every try fails the player is told, and no more tries follow', async () => {
	let generations = 0;

	behaves = (generation): {ms: number; works: boolean} => {
		generations = Math.max(generations, generation + 1);

		return {ms: 0, works: false};
	};

	const game = start();

	await pass(config.mapCode.retryAfterSeconds.reduce((a, b) => a + b) + 5);
	expect(showMapFailed).toHaveBeenCalledTimes(1);
	expect(game.loaded).toHaveBeenCalledWith(null);
	await pass(60);
	expect(generations).toBe(config.mapCode.retryAfterSeconds.length + 1);
});

test('a very long wait is said, and taken back when the map code comes', async () => {
	behaves = (): {ms: number; works: boolean} => ({ms: (config.mapCode.slowNoticeSeconds + 10) * 1000, works: true});

	const game = start();

	await pass(config.mapCode.slowNoticeSeconds + 2);
	expect(showMapSlow).toHaveBeenCalledTimes(1);
	expect(hide).not.toHaveBeenCalled();
	await pass(12);
	expect(hide).toHaveBeenCalledTimes(1);
	expect(game.made()).toEqual(['54891,28050']);
});
