import {Interaction, pickInteraction} from './interact';

const at = (label: string, x: number, z: number): Interaction => ({label, x, z, run: (): void => {}});
const door = at('開門', 10, 0);
const car = at('上車', 0, 10);

test('nothing in reach, no prompt', () => {
	expect(pickInteraction([], {x: 0, z: 0, yaw: 0})).toBeNull();
});

test('the one looked at wins', () => {
	expect(pickInteraction([door, car], {x: 0, z: 0, yaw: 0.2})).toBe(door);
	expect(pickInteraction([door, car], {x: 0, z: 0, yaw: Math.PI / 2})).toBe(car);
});

test('a whole turn more is the same look', () => {
	expect(pickInteraction([car, door], {x: 0, z: 0, yaw: -2 * Math.PI})).toBe(door);
});
