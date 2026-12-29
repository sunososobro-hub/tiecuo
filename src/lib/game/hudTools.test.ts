import {getHudTools} from './hudTools';

describe('what is behind the gear while playing (#903)', () => {
	test('every button that left the screen is in the menu', () => {
		expect(getHudTools(true, false).map(({key}) => key)).toEqual(['view', 'sound', 'shot']);
	});

	test('the sound item says what it will do, and is left out without sound', () => {
		expect(getHudTools(true, true)[1].label).toBe('開聲音');
		expect(getHudTools(true, false)[1].label).toBe('靜音');
		expect(getHudTools(true, null).map(({key}) => key)).toEqual(['view', 'shot']);
	});

	test('nothing of it from the air', () => {
		expect(getHudTools(false, false)).toEqual([]);
	});
});
