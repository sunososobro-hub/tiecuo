import * as config from '~/resources/config.json';
import getMapmoor from '~/lib/mapmoor';
import MathUtils from '~/lib/math/MathUtils';
import {getDistrictKind, getSettlementOptions} from './villageRoads';

const places: [string, number, number, string | null][] = [
	['蘆洲區', 25.085, 121.473, 'district'], ['綠島鄉', 22.6614, 121.474, 'township'], ['埔里鎮', 23.965, 120.968, 'town'], ['花蓮市', 23.985, 121.6, 'city'],
	['the sea', 24, 122.1, null], ['Japan', 35.5, 138.7, null]
];

test.each(places)('%s', (_, lat, lon, kind) => expect(getDistrictKind(lat, lon)).toBe(kind));

test('a place in a tile is looked up where it is in the world', () => {
	const [x, y] = [54881, 28530];
	const {getRegion} = getSettlementOptions({settlement: {}, village: {}, walls: {}}, MathUtils.tile2meters(x, y + 1, 16));

	expect(getRegion(300, 300)).toBe('township');
});

test('every kind has a number in mapmoor, and config.json names nothing mapmoor does not know', () => {
	const {getSettlementDefaults, getVillageDefaults, getRoadWallDefaults} = getMapmoor() as any;

	expect(Object.keys(getSettlementDefaults().region).sort()).toEqual(['city', 'district', 'town', 'township']);

	for (const [name, defaults] of Object.entries({settlement: getSettlementDefaults(), village: getVillageDefaults(), walls: getRoadWallDefaults()})) {
		expect(Object.keys(defaults)).toEqual(expect.arrayContaining(Object.keys((config.villageRoads as any)[name])));
	}
});
