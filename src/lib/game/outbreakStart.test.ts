import {armNewcomer} from "./outbreakStart";
import {kindOfCell} from "./ownPlaces";

it('a new player has a billhook and a pistol with six rounds', () => {
	const arms = {}, rounds = {};
	armNewcomer(arms, rounds);

	expect(arms).toEqual({billhook: 1, worn_pistol: 1});
	expect(rounds).toEqual({worn_pistol: 6});
});

it('tells the kind of a cell from what the map has there', () => {
	expect(kindOfCell([{railway: 'station'}])).toBe('hot');
	expect(kindOfCell([{amenity: 'marketplace'}])).toBe('hot');
	expect(kindOfCell([{}, {}, {}])).toBe('home');
	expect(kindOfCell([])).toBe('rural');
});
