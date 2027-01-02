import {getSpeedDigits} from './dials';

test('the speed on the dials: no noughts in front, a nought when it stands', () => {
	expect(getSpeedDigits(0)).toEqual([10, 10, 0]);
	expect(getSpeedDigits(7 / 3.6)).toEqual([10, 10, 7]);
	expect(getSpeedDigits(-20 / 3.6)).toEqual([10, 2, 0]);
	expect(getSpeedDigits(105 / 3.6)).toEqual([1, 0, 5]);
	expect(getSpeedDigits(33)).toEqual([1, 1, 9]);
});
