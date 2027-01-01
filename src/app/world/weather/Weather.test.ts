/**
 * @jest-environment node
 */
import {Weather} from './Weather';
import {applyWeather, Spell} from '~/lib/game/weather';

const Rain: Spell[] = [['rain', 60], ['clear', 0]];

function pass(weather: Weather, seconds: number, step: number): void {
	for (let i = 0; i < Math.round(seconds / step); i++) {
		weather.update(step);
	}
}

afterEach(() => applyWeather());

test('without a plan nothing changes, ever: no rain, no clouds, the usual mist, the same wind', () => {
	const weather = new Weather();
	const first = JSON.parse(JSON.stringify(weather.state));
	pass(weather, 3600, 0.5);
	expect({...JSON.parse(JSON.stringify(weather.state)), time: 0}).toEqual(first);
	expect(weather.state).toMatchObject({rain: 0, clouds: 0, mist: 1, wetness: 0});
	expect(weather.state.wind[0]).toBeCloseTo(0.9, 2);
	expect(weather.state.wind[1]).toBeCloseTo(0.35, 2);
});

test('the road gets wet slowly, stands full, and dries slowly after the rain', () => {
	const weather = new Weather([['clear', 10], ['rain', 300], ['clear', 0]]);
	pass(weather, 15, 1 / 30);
	expect(weather.state.rain).toBeGreaterThan(0);
	expect(weather.state.wetness).toBeLessThan(0.1);
	pass(weather, 290, 1 / 30);
	expect(weather.state.wetness).toBeGreaterThan(0.95);
	pass(weather, 180, 1 / 30);
	expect(weather.state.rain).toBe(0);
	expect(weather.state.wetness).toBeGreaterThan(0.3);
	expect(weather.state.wetness).toBeLessThan(0.9);
	pass(weather, 3000, 0.25);
	expect(weather.state.wetness).toBe(0);
});

test('two players see the same, whatever their frames and whenever they hear of it', () => {
	let now = 0;
	const [a, b] = [new Weather(Rain), new Weather()];
	// both had been in the street for a while
	pass(a, 7, 0.1);
	pass(b, 3, 0.1);
	a.share(Rain, 1234, () => now);
	now = 0.8;
	b.share(Rain, 1234, () => now);

	for (let i = 0; i < 3000; i++) {
		now += 1 / 30;
		a.update(1 / 30);

		if (i % 7 === 0) {
			b.update(7 / 30);
		}
	}

	b.update(0);
	expect(b.state).toEqual(a.state);
	expect(a.state.rain).toBeLessThan(0.1);
	expect(a.state.wetness).toBeGreaterThan(0.3);

	// one of them leaves
	const wet = a.state.wetness;
	a.keepAlone();
	a.update(1);
	expect(a.state.time).toBeCloseTo(now + 1, 6);
	expect(a.state.wetness).toBeLessThan(wet);
});

test('what was missed behind another page is caught up with', () => {
	const often = new Weather([['clear', 20], ['rain', 20]]);
	const seldom = new Weather([['clear', 20], ['rain', 20]]);
	pass(often, 210, 0.5);
	seldom.update(210);
	expect(seldom.state).toEqual(often.state);
});

test('the config may come late, and the address goes before it', () => {
	const [usual, asked] = [new Weather(), new Weather([['fog', 0]])];
	applyWeather({plan: [['rain', 0]]});
	expect(usual.state.rain).toBeGreaterThan(0.5);
	expect(usual.state.wetness).toBe(1);
	expect(asked.state.rain).toBe(0);
});
