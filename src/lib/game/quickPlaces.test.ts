import {areaName, nearestPlaces} from './quickPlaces';
import {readFileSync} from 'fs';

describe('quick places of the menu', () => {
	const places: {name: string; lat: number; lon: number}[] = JSON.parse(readFileSync('src/resources/config.json', 'utf8')).places;

	it('are those near where one is, north or south', () => {
		expect(nearestPlaces(places, {lat: 25.04, lon: 121.52}).map(p => p.name)).toContain('台北 101');
		expect(nearestPlaces(places, {lat: 22.63, lon: 120.3}).map(p => p.name)).toContain('高雄駁二');
		expect(nearestPlaces(places, {lat: 25.04, lon: 121.52})).toHaveLength(4);
	});

	it('leave out the one stood at, and are none without a place', () => {
		expect(nearestPlaces(places, {lat: 25.0337, lon: 121.5648}).map(p => p.name)).not.toContain('台北 101');
		expect(nearestPlaces(places, null)).toEqual([]);
	});

	it('all lie in or around Taiwan', () => {
		for (const {lat, lon} of places) {
			expect(lat > 20 && lat < 27 && lon > 116 && lon < 123).toBe(true);
		}
	});

	it('names the area from what Nominatim answers', () => {
		expect(areaName({county: '臺東縣', town: '綠島鄉'})).toBe('臺東縣 綠島鄉');
		expect(areaName({city: '臺北市', suburb: '信義區'})).toBe('臺北市 信義區');
		expect(areaName(undefined)).toBe('');
	});
});
