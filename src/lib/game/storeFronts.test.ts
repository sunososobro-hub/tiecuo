import {expect, test} from '@jest/globals';
import {getStoreFront} from './storeFronts';

test('the two chains always get their own colors', () => {
	for (const id of [1, 2]) {
		expect(getStoreFront({brand: '7-Eleven'}, id)).toBe('a');
		expect(getStoreFront({name: '統一超商 楊梅門市'}, id)).toBe('a');
		expect(getStoreFront({name: '全家便利商店'}, id)).toBe('b');
		expect(getStoreFront({'brand:en': 'FamilyMart'}, id)).toBe('b');
	}
	expect([1, 2].map(id => getStoreFront({}, id))).toEqual(['b', 'a']);
});
