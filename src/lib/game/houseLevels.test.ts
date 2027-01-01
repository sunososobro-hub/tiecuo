import getHouseLevels from './houseLevels';

test('houses of 綠島 get 2 to 3 storeys, those of the rest of Taiwan keep what mapmoor gives', () => {
	// 南寮 and 公館 on the island, 台北 and 蘭嶼 off it
	expect(getHouseLevels(22.6716, 121.4737)).toEqual({houseLevels: [2, 3], mostUpperFloors: 2});
	expect(getHouseLevels(22.6775, 121.4925)).toEqual({houseLevels: [2, 3], mostUpperFloors: 2});
	expect(getHouseLevels(25.04, 121.56)).toEqual({});
	expect(getHouseLevels(22.045, 121.548)).toEqual({});
});
