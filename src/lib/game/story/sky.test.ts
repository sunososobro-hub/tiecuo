import {findSkyMistakes, getSky} from './sky';
import {getSurvival} from './survival';

const {weather} = getSurvival().outbreak;

test('the sky is blue on days 0 to 2, and grey with rain now and then from day 3', () => {
	expect([0, 1.5, 2.99].map(day => getSky(weather, day).plan)).toEqual(Array(3).fill([['clear', 0]]));
	expect(getSky(weather, 3)).toEqual({plan: weather.plan, since: 3});

	const kinds = weather.plan.map(([kind]) => kind);

	expect(kinds).not.toContain('clear');
	expect(kinds).toEqual(expect.arrayContaining(['cloudy', 'rain']));
	expect(weather.plan.every(([, seconds]) => seconds > 0)).toBe(true);
});

test('a wrong number is told', () => {
	expect(findSkyMistakes(weather)).toEqual([]);
	expect(findSkyMistakes({from: -1, plan: [['hail', 1]]})).toHaveLength(2);
});
