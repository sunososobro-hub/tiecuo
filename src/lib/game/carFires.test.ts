import {chooseBurning, FireCell} from "./carFires";

describe('burning cars', () => {
	const car = (x: number, z: number): {x: number; z: number; scale: number} => ({x, z, scale: 1});

	it('lights one car in each square, whatever the order', () => {
		const cars = [car(1, 1), car(10, 5), car(20, 30), car(FireCell + 5, 1)];
		const chosen = chooseBurning(cars);

		expect(chosen).toHaveLength(2);
		expect(new Set(chooseBurning([...cars].reverse()))).toEqual(new Set(chosen));
	});

	it('lights nothing where no car stands', () => {
		expect(chooseBurning([])).toEqual([]);
	});
});
