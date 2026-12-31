import {getWaitingPlace} from './menuState';
import {StartPlaces} from '../../lib/game/mode';
import {IslandStart, showIsland} from '../../lib/scenery/island';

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

	// without this one woke up at the kept home or in the usual town instead
	test('the address of the island: its harbor, and nowhere else without the island', () => {
		expect(getWaitingPlace(false, 'relax')).toBeNull();
		showIsland(true);
		expect(getWaitingPlace(false, 'relax')).toEqual(IslandStart);
		expect(getWaitingPlace(true, 'relax')).toEqual(StartPlaces.infect);
		expect(getWaitingPlace(false, 'zombie')).toBeNull();
		showIsland(false);
	});
});
