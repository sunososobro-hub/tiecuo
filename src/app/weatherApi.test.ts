import {isOnMap, onRequest} from '../../functions/api/weather.js';

const {DatabaseSync} = (process as any).getBuiltinModule('node:sqlite');

// What Open-Meteo really answered on 2027-01-01 at 12:10 UTC (sunososobro-hub/partmoor#175): the sea off Ludao, its wind, and Yushan
const Now = Date.UTC(2027, 0, 1, 12, 10);
const Hour = 1798804800;
const Sea = {
	latitude: 22.666672, longitude: 121.5, elevation: 0,
	hourly_units: {time: 'unixtime', wave_height: 'm', swell_wave_peak_period: 'undefined', swell_wave_period: 's'},
	hourly: {
		time: [Hour], wave_height: [2.84], swell_wave_height: [0.80], swell_wave_peak_period: [null as number], swell_wave_period: [7.85],
		swell_wave_direction: [75], wind_wave_height: [2.60], wind_wave_period: [6.05], wind_wave_direction: [29]
	}
};
const Wind = {
	latitude: 22.671352, longitude: 121.52807, elevation: 0,
	hourly_units: {time: 'unixtime', wind_speed_10m: 'm/s', wind_direction_10m: '°', wind_gusts_10m: 'm/s'},
	hourly: {time: [Hour], wind_speed_10m: [12.72], wind_direction_10m: [27], wind_gusts_10m: [17.80]}
};
const Yushan = {
	latitude: 23.44464, longitude: 120.94637, elevation: 3479,
	hourly_units: {time: 'unixtime', temperature_2m: '°C', snow_depth: 'm', snowfall: 'cm', freezing_level_height: 'm'},
	hourly: {time: [Hour], temperature_2m: [-3.4], snow_depth: [0], snowfall: [0], freezing_level_height: [4780]}
};
const LudaoSea = 'kind=sea&lat=22.66&lon=121.5';
const YushanLand = 'kind=land&lat=23.47&lon=120.957';

function createD1(): {db: any; sqlite: any} {
	const sqlite = new DatabaseSync(':memory:');
	const exec = (sql: string, values: unknown[]): object[] => sqlite.prepare(sql)
		.all(Object.fromEntries([...sql.matchAll(/\?(\d+)/g)].map(m => ['?' + m[1], values[Number(m[1]) - 1]]))).map((row: object) => ({...row}));
	const prepare = (sql: string, values: unknown[] = []): any => ({
		bind: (...more: unknown[]): any => prepare(sql, more),
		run: async (): Promise<unknown> => exec(sql, values),
		all: async (): Promise<unknown> => ({results: exec(sql, values)})
	});

	return {db: {prepare, batch: async (all: any[]): Promise<void> => {
		for (const one of all) {
			await one.run();
		}
	}}, sqlite};
}

const outside = jest.fn();
const realFetch = global.fetch;
let address = 0;

async function ask(query: string, BOARD?: any, more: RequestInit = {}): Promise<{status: number; body: any; cache: string}> {
	// an address of its own each time: the guard counts them for a minute
	const request = new Request(`https://tiecuo.pages.dev/api/weather?${query}`, {headers: {'cf-connecting-ip': `192.0.2.${++address}`}, ...more});
	const answer = await onRequest({request, env: {BOARD}});

	return {status: answer.status, body: await answer.json(), cache: answer.headers.get('cache-control')};
}

beforeEach(() => {
	jest.spyOn(Date, 'now').mockReturnValue(Now);
	outside.mockReset().mockImplementation(async (url: string) => {
		const {host, searchParams} = new URL(url);
		const isLand = searchParams.get('hourly').includes('temperature_2m');

		return new Response(JSON.stringify(host.startsWith('marine') ? Sea : isLand ? Yushan : Wind));
	});
	global.fetch = outside as any;
});

afterEach(() => {
	jest.restoreAllMocks();
	global.fetch = realFetch;
});

test('the sea off Ludao, from a real answer', async () => {
	const {db} = createD1();
	const {status, body, cache} = await ask(LudaoSea, db);

	expect(status).toBe(200);
	expect(body).toMatchObject({kind: 'sea', live: true, at: Hour * 1000, lat: 22.7, lon: 121.5, source: {text: 'Weather data by Open-Meteo.com'}});
	expect(body.values).toEqual({
		windSpeed: 12.72, windFrom: 27, gust: 17.8, waveHeight: 2.84,
		// the model has no peak: its mean period
		swellHeight: 0.8, swellPeriod: 7.85, swellFrom: 75,
		windWaveHeight: 2.6, windWavePeriod: 6.05, windWaveFrom: 29
	});
	expect(cache).toBe('public, max-age=3600');
	expect(outside).toHaveBeenCalledTimes(2);

	// the next player is answered out of the database
	expect((await ask('kind=sea&lat=22.74&lon=121.46', db)).body).toEqual(body);
	expect(outside).toHaveBeenCalledTimes(2);
});

test('the air on Yushan, from a real answer', async () => {
	const {status, body} = await ask(YushanLand, createD1().db);

	expect(status).toBe(200);
	expect(body).toMatchObject({kind: 'land', live: true, at: Hour * 1000, lat: 23.45, lon: 120.95});
	expect(body.values).toEqual({elevation: 3479, temperature: -3.4, snowDepth: 0, snowfall: 0, freezingHeight: 4780});
	expect(outside).toHaveBeenCalledTimes(1);
});

test('only places on the map: nothing is asked outside for others', async () => {
	const {db} = createD1();
	const tokyo = 'lat=35.68&lon=139.76';

	for (const query of [`kind=sea&${tokyo}`, `kind=land&${tokyo}`, 'kind=sea&lat=21.6&lon=121', 'kind=sea&lat=24&lon=122.4', 'kind=land&lat=22.3&lon=114.17', 'kind=sea&lat=35.36&lon=138.73']) {
		expect([query, (await ask(query, db)).status]).toEqual([query, 403]);
	}

	for (const query of ['', 'kind=sea', 'kind=air&lat=23&lon=121', 'kind=sea&lat=x&lon=121']) {
		expect([query, (await ask(query, db)).status]).toEqual([query, 400]);
	}

	expect((await ask(LudaoSea, db, {method: 'POST'})).status).toBe(405);
	expect(outside).not.toHaveBeenCalled();
});

test('the whole map may be asked about', () => {
	const [west, south, east, north] = [118, 21.7, 122.2, 26.5];          // tools/map/area.json of mapmoor, which cuts the map

	for (const kind of ['sea', 'land']) {
		for (const [lat, lon] of [[south, west], [north, east], [24.43, 118.32], [26.37, 120.49], [22.05, 121.55]]) {
			expect(isOnMap(lat, lon, kind)).toBe(true);
		}

		expect(isOnMap(south - .05, west, kind) || isOnMap(north, east + .05, kind)).toBe(false);
	}

	// the squares at the corners of Fuji's map
	expect([[35.3, 138.6], [35.6, 138.9], [35.35, 138.75]].every(([lat, lon]) => isOnMap(lat, lon, 'land'))).toBe(true);
	expect(isOnMap(35.65, 138.9, 'land')).toBe(false);
});

test('no database (the test site): not live, nothing asked outside', async () => {
	const {status, body} = await ask(LudaoSea);

	expect(status).toBe(200);
	expect(body).toEqual({kind: 'sea', live: false, why: 'off', again: 86400});
	expect(outside).not.toHaveBeenCalled();
});

test('a broken database: not live either', async () => {
	const broken = (): never => {
		throw new Error('gone');
	};
	const {status, body} = await ask(LudaoSea, {prepare: broken, batch: broken});

	expect(status).toBe(200);
	expect(body).toMatchObject({live: false, why: 'down'});
	expect(outside).not.toHaveBeenCalled();
});

test('too slow outside: given up in time, and left alone for a while', async () => {
	const {db} = createD1();
	const timeout = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
		const stop = new AbortController();
		setTimeout(() => stop.abort(), 20);

		return stop.signal;
	});
	outside.mockImplementation((url: string, {signal}: RequestInit) => new Promise((resolve, reject) => {
		signal.addEventListener('abort', () => reject(new Error('too slow')));
	}));

	for (const query of [LudaoSea, LudaoSea, YushanLand]) {
		const {status, body} = await ask(query, db);

		expect(status).toBe(200);
		expect(body).toMatchObject({live: false, why: 'down', again: 600});
	}

	expect(timeout).toHaveBeenCalledWith(8000);
	expect(outside).toHaveBeenCalledTimes(1);
});

test('no more than the share of a day is asked outside', async () => {
	const {db, sqlite} = createD1();
	// the first question makes the tables
	await ask(YushanLand, db);
	expect(sqlite.prepare(`SELECT n FROM pm_day WHERE name='tiecuo/weather-outside'`).get().n).toBe(1);
	sqlite.exec(`UPDATE pm_day SET n=2000 WHERE name='tiecuo/weather-outside'`);

	const {status, body} = await ask(LudaoSea, db);

	expect(status).toBe(200);
	expect(body).toMatchObject({kind: 'sea', live: false, why: 'full'});
	expect(body.again).toBeGreaterThan(3600);
	// what is known is still given
	expect((await ask(YushanLand, db)).body.live).toBe(true);
	expect(outside).toHaveBeenCalledTimes(1);
});

test('one address cannot go on and on', async () => {
	const {db} = createD1();
	const statuses = [];

	for (let i = 0; i < 31; i++) {
		statuses.push((await ask(YushanLand, db, {headers: {'cf-connecting-ip': '198.51.100.7'}})).status);
	}

	expect(statuses).toEqual([...Array(30).fill(200), 429]);
});
