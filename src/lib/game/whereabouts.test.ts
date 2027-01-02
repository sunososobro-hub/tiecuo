import {addTrack, getTrack, googleMapUrl, onRiding, setOwnSpot} from './whereabouts';
import {findRoadName, joinPlace} from './roadName';
import {readTowns, Topology, whereIs} from './taiwanMap';
import * as data from '../../resources/taiwanTowns.json';

test('the way gone is a point every few metres, and broken where one was put somewhere else', () => {
	[0, 3, 9, 20, 5000, 5010].forEach(x => addTrack(x, 0, 1));
	expect(getTrack()).toEqual([{x: 0, z: 0}, {x: 9, z: 0}, {x: 20, z: 0}, null, {x: 5000, z: 0}, {x: 5010, z: 0}]);
});

test('the map hears of getting in and out, not of every frame', () => {
	const heard: boolean[] = [];
	onRiding(value => heard.push(value));
	[false, true, true, false].forEach(value => setOwnSpot({x: 0, z: 0}, value));
	expect(heard).toEqual([false, true, false]);
});

test('the link to the real map', () => {
	expect(googleMapUrl({lat: 24.842781234, lon: 121.3332599})).toBe('https://www.google.com/maps?q=24.842781,121.333260');
});

test('the nearest named road, as people say its number', () => {
	const line: [number, number][][] = [[[0, 0], [1, 0]]];
	const far: [number, number][][] = [[[0, 0.5], [1, 0.5]]];
	const find = (ref: string, name: string): string => findRoadName([{lines: far, ref: '', name: '別條'}, {lines: line, ref, name}], 0.4, 0.01, 0.05);

	expect([find('台7乙', '三民路'), find('臺7乙線;縣112', ''), find('7', '中正路'), find('', '中正路'), find('X1', '')])
		.toEqual(['台 7 乙', '台 7 乙', '中正路', '中正路', 'X1']);
	expect(findRoadName([{lines: line, ref: '台3', name: ''}], 0.4, 0.2, 0.05)).toBe('');
	expect([joinPlace('台 7 乙', '桃園市復興區'), joinPlace('', '桃園市復興區'), joinPlace('', '')]).toEqual(['台 7 乙・桃園市復興區', '桃園市復興區', '']);
});

test('the towns of the three places of #1401', () => {
	const areas = readTowns(data as unknown as Topology);

	expect([[24.84278, 121.33326], [24.85110, 121.34462], [25.0478, 121.5170]].map(([lat, lon]) => whereIs(areas, lat, lon)))
		.toEqual(['桃園市復興區', '桃園市大溪區', expect.stringMatching(/^[臺台]北市/)]);
});
