import {describe, expect, it} from '@jest/globals';
import {arrow, getCounts, nearest, parsePlaces, setCounts} from './survival';

describe('survival', () => {
	it('marks the sample numbers until real ones arrive', () => {
		expect(getCounts().sample).toBe(true);
		setCounts({alive: 1, infected: 2, zombie: 3});
		expect(getCounts()).toEqual({counts: {alive: 1, infected: 2, zombie: 3}, sample: false});
		setCounts(null);
		expect(getCounts().sample).toBe(true);
	});

	it('finds the nearest place of a kind', () => {
		const places = parsePlaces({elements: [
			{lat: 24.92, lon: 121.14, tags: {shop: 'convenience'}},
			{center: {lat: 24.91, lon: 121.15}, tags: {shop: 'supermarket'}},
			{lat: 24.91, lon: 121.14, tags: {amenity: 'pharmacy'}}
		]});
		const food = nearest(places, 'food', 24.91, 121.14);

		expect(Math.round(food.bearing)).toBe(90);
		expect(food.distance).toBeGreaterThan(900);
		expect(food.distance).toBeLessThan(1100);
		expect(nearest(places, 'water', 24.91, 121.14)).toBeNull();
	});

	it('points relative to where you face', () => {
		expect(arrow(90, 0)).toBe('→');
		expect(arrow(90, 90)).toBe('↑');
		expect(arrow(10, 350)).toBe('↑');
		expect(arrow(0, 90)).toBe('←');
	});
});
