import {getWaitingPlace} from './menuState';
import {StartPlaces} from '../../lib/game/mode';

describe('where the camera waits (#874)', () => {
	test('behind the home page: where the main button leads', () => {
		expect(getWaitingPlace(true, 'zombie')).toEqual(StartPlaces.infect);
	});

	test('a game of the dead asked for before a reload', () => {
		expect(getWaitingPlace(false, 'infect')).toEqual(StartPlaces.infect);
	});

	test('a link straight to the map is left alone', () => {
		expect(getWaitingPlace(false, 'zombie')).toBeNull();
	});
});
