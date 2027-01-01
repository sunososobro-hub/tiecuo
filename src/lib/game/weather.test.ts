import * as config from '../../resources/config.json';
import {AlwaysClear, applyWeather, getChanges, MostSpells, NearGround, readAskedPlan, readPlan, WeatherDefaults, WeatherRules} from './weather';

afterEach(() => applyWeather());

test('the game as it comes has a clear sky for ever', () => {
	applyWeather((config as unknown as {weather: unknown}).weather);
	expect(WeatherRules).toEqual(WeatherDefaults);
	expect([...getChanges(WeatherRules.plan)]).toEqual([]);
});

test('nonsense in the config leaves the sky clear', () => {
	for (const plan of [undefined, 'rain', [], [['hail', 60]], [['snow', 0]], [['rain']], [['rain', -1]], [['rain', 0.1]], [['rain', NaN]],
		Array.from({length: MostSpells + 1}, () => ['rain', 60])]) {
		applyWeather({plan, wets: 0, dries: 'long', wettest: 2});
		expect(WeatherRules).toEqual(WeatherDefaults);
	}

	applyWeather({plan: [['rain', 60], ['clear', 600]], wets: 20});
	expect(WeatherRules).toEqual({plan: [['rain', 60], ['clear', 600]], wets: 20, dries: 300, wettest: 0.7});
});

test('the address', () => {
	expect(readAskedPlan('?nostats=1')).toBeNull();
	expect(readAskedPlan('?weather=rain')).toEqual([['rain', 0]]);
	expect(readAskedPlan('?weather=rain:60,clear')).toEqual([['rain', 60], ['clear', 0]]);
	expect(readAskedPlan('?weather=hail')).toBeNull();
	expect(readAskedPlan('?weather=rain:x')).toBeNull();
});

test('a plan goes round, or stops at what stays', () => {
	expect([...getChanges([['rain', 60], ['clear', 0]])]).toEqual([{kind: 'clear', at: 60}]);
	const round = getChanges([['clear', 100], ['rain', 50]]);
	expect([1, 2, 3].map(() => round.next().value)).toEqual([{kind: 'rain', at: 100}, {kind: 'clear', at: 150}, {kind: 'rain', at: 250}]);
	expect([...getChanges([['rain', 60]])]).toEqual([]);
});

test('a plan of the longest kind fits in one message to the other player (tools/duel: 512)', () => {
	const plan = Array.from({length: MostSpells}, () => ['drizzle', 86399.123]);
	expect(readPlan(plan)).not.toBeNull();
	expect(JSON.stringify(['go', Date.now(), plan]).length).toBeLessThan(400);
});

test('the wind of a clear day is what the mist has always had', () => {
	const from = (AlwaysClear.windFrom + 90) * Math.PI / 180;
	const speed = AlwaysClear.windSpeed * NearGround;
	expect(-Math.sin(from) * speed).toBeCloseTo(0.9, 2);
	expect(Math.cos(from) * speed).toBeCloseTo(0.35, 2);
	expect(AlwaysClear.gust).toBe(AlwaysClear.windSpeed);
});
