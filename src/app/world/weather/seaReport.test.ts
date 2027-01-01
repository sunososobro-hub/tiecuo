import MathUtils from "~/lib/math/MathUtils";
import {SeaConfig} from "~/lib/scenery/seaState";
import {createSeaReport} from "./seaReport";

const {most, states: {medium}} = SeaConfig;
const Ludao = MathUtils.degrees2meters(22.65498, 121.47393);
/** As /api/weather answered for the sea off Ludao, 2027-01-02 */
const Answer = {
	kind: 'sea', live: true, at: 1798837200000, lat: 22.7, lon: 121.5,
	values: {windSpeed: 11.37, windFrom: 17, gust: 15.4, waveHeight: 2.28, swellHeight: 0.76, swellPeriod: 9.4, swellFrom: 43, windWaveHeight: 1.88, windWavePeriod: 5.2, windWaveFrom: 29},
	source: {text: 'Weather data by Open-Meteo.com', url: 'https://open-meteo.com/', licence: 'https://creativecommons.org/licenses/by/4.0/'}
};
const Real = {windSpeed: 11.37, windFrom: 17, swellHeight: 0.76, swellPeriod: 9.4, swellFrom: 43};
const realFetch = global.fetch;
const realTimeout = AbortSignal.timeout;
const ask = jest.fn();
const settle = async (): Promise<void> => {
	for (let i = 0; i < 30; i++) {
		await Promise.resolve();
	}
};
const answer = (body: unknown, status: number = 200): void => {
	const made: unknown = {ok: status < 400, status, headers: new Map(), json: async (): Promise<unknown> => body, clone: () => made};

	ask.mockImplementation(async () => made);
};

beforeEach(() => {
	ask.mockReset();
	global.fetch = ask;
	AbortSignal.timeout = (): AbortSignal => new AbortController().signal;
	globalThis.localStorage?.clear();
});

afterEach(() => {
	jest.restoreAllMocks();
	global.fetch = realFetch;
	AbortSignal.timeout = realTimeout;
});

test('the sea of today comes little by little, and is there at once while nobody sees it', async () => {
	answer(Answer);

	const sea = createSeaReport({...medium, most});
	const before = {...sea.update(0, true)};

	expect(before).toEqual(medium);
	sea.look(Ludao.x, Ludao.y);
	await settle();
	expect(ask).toHaveBeenCalledTimes(1);
	expect(ask.mock.calls[0][0]).toBe('/api/weather?kind=sea&lat=22.7&lon=121.5');

	const first = {...sea.update(1 / 60, true)};

	expect(first.windSpeed).toBeGreaterThan(medium.windSpeed);
	expect(first.windSpeed - medium.windSpeed).toBeLessThan(0.01);

	for (let i = 0; i < 90 * 60; i++) {
		sea.update(1 / 60, true);
	}

	expect(Math.abs(sea.update(0, true).windSpeed - Real.windSpeed)).toBeLessThan(0.1);
	expect(sea.update(0, false)).toMatchObject(Real);
	// not in the answer: worked out of the wind and its waves
	expect(sea.update(0, false).fetch).toBeGreaterThan(50);
	expect(Object.keys(sea.update(0, false)).sort()).toEqual(Object.keys(medium).sort());
});

test('however often it is looked, one question for the same sea', async () => {
	answer(Answer);

	const sea = createSeaReport({...medium, most});

	for (let i = 0; i < 50; i++) {
		sea.look(Ludao.x + i * 20, Ludao.y);
		await settle();
	}

	expect(ask).toHaveBeenCalledTimes(1);
});

test('a place the server has no answer for does not cost the next one its own', async () => {
	answer(Answer);

	const sea = createSeaReport({...medium, most});

	// where the camera is before it is put anywhere, and the coast below Mount Fuji
	for (const {x, y} of [{x: 0, y: 0}, MathUtils.degrees2meters(35.1, 138.86)]) {
		sea.look(x, y);
		await settle();
	}

	expect(ask).not.toHaveBeenCalled();
	sea.look(Ludao.x, Ludao.y);
	await settle();
	expect(ask).toHaveBeenCalledTimes(1);
});

test('the sea of config.json goes on where there is nothing real', async () => {
	const nothing: [string, () => void][] = [
		['the test site', (): void => answer({kind: 'sea', live: false, why: 'off', again: 86400})],
		['used up', (): void => answer({error: 'full', until: Date.now() + 3600000}, 429)],
		['no such page', (): void => answer(null, 404)],
		['no answer', (): void => void ask.mockRejectedValue(new Error('too slow'))],
		['holes', (): void => answer({...Answer, values: {windSpeed: null}})]
	];

	for (const [name, prepare] of nothing) {
		globalThis.localStorage?.clear();
		prepare();

		const sea = createSeaReport({...medium, most});

		sea.look(Ludao.x, Ludao.y);
		await settle();

		for (const isSeen of [true, false]) {
			expect([name, {...sea.update(1, isSeen)}]).toEqual([name, medium]);
		}
	}
});
