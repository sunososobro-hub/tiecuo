import {describe, expect, it} from '@jest/globals';
import {arrow, fetchPlaces, getCounts, nearest, parsePlaces, setCounts} from './survival';
import {shopSite} from './supplies';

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

	it('knows which places keep stock, and by which OSM object', () => {
		const places = parsePlaces({elements: [
			{type: 'way', id: 7, center: {lat: 24.9, lon: 121.1}, tags: {shop: 'doityourself'}},
			{type: 'node', id: 7, lat: 24.9, lon: 121.1, tags: {amenity: 'police'}},
			{type: 'relation', id: 9, center: {lat: 24.9, lon: 121.1}, tags: {landuse: 'military'}},
			{type: 'node', id: 8, lat: 24.9, lon: 121.1, tags: {amenity: 'school'}}
		]});

		expect(places.map(shopSite)).toEqual([
			{shop: 'hardware', id: 7, osmType: 1},
			{shop: 'police', id: 7, osmType: 0},
			{shop: 'military', id: 9, osmType: 2},
			null
		]);
		expect(places[0].kind).toBe('hardware');
	});

	it('points relative to where you face', () => {
		expect(arrow(90, 0)).toBe('→');
		expect(arrow(90, 90)).toBe('↑');
		expect(arrow(10, 350)).toBe('↑');
		expect(arrow(0, 90)).toBe('←');
	});
});

describe('fetchPlaces', () => {
	const signal = new AbortController().signal;
	const answer = (status: number, json: object = {}): Response =>
		({ok: status === 200, status, json: async () => json}) as unknown as Response;
	const places = {elements: [{lat: 24.9, lon: 121.1, tags: {shop: 'convenience'}}]};
	const serve = (...answers: Response[]): typeof fetch => async () => answers.shift();

	it('asks the next server when one fails', async () => {
		const found = await fetchPlaces(['a', 'b'], 'q', signal, serve(answer(429), answer(200, places)));
		expect(found).toHaveLength(1);
	});

	it('takes an empty answer as nothing around', async () => {
		await expect(fetchPlaces(['a'], 'q', signal, serve(answer(200, {elements: []})))).resolves.toEqual([]);
	});

	it('says why the first server failed', async () => {
		await expect(fetchPlaces(['a', 'b'], 'q', signal, serve(answer(406), answer(502)))).rejects.toThrow('406');
	});

	it('does not take a timed out query for nothing around', async () => {
		const busy = answer(200, {elements: [], remark: 'runtime error: Query timed out'});
		await expect(fetchPlaces(['a'], 'q', signal, serve(busy))).rejects.toThrow('伺服器忙');
	});
});
