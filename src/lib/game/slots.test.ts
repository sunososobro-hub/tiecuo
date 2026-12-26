import {Game, SaveKey, writeGame} from "./save";
import {listGames, resume, setAside, Storage} from "./slots";

const game = (story: number): string => writeGame({
	survivor: {food: 1, meals: 1, water: 0, money: 0, lived: story}, stash: {meals: 0, water: 0, medicine: 0},
	arms: {}, homeArms: {}, taken: {}, home: {x: 1, z: 2}, story, savedAt: 1
} as Game);

function memory(): Storage {
	const items = new Map<string, string>();

	return {
		getItem: key => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
		removeItem: key => void items.delete(key)
	};
}

test('a new person does not write over the old one', () => {
	const storage = memory();
	storage.setItem(SaveKey, game(1));
	setAside(storage);

	expect(storage.getItem(SaveKey)).toBe(null);
	storage.setItem(SaveKey, game(2));
	expect(listGames(storage).map(({game}) => game.story)).toEqual([2, 1]);
});

test('taking up an earlier one keeps the one in play', () => {
	const storage = memory();
	storage.setItem(SaveKey, game(1));
	setAside(storage);
	storage.setItem(SaveKey, game(2));
	resume(storage, 0);

	expect(listGames(storage).map(({game}) => game.story)).toEqual([1, 2]);
	resume(storage, -1);
	expect(listGames(storage).map(({game}) => game.story)).toEqual([1, 2]);
});

test('damaged texts are left out', () => {
	const storage = memory();
	storage.setItem('survival.others', 'not a list');

	expect(listGames(storage)).toEqual([]);
});
