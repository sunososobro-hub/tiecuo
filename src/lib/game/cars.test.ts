import {applyCarSockets, CarKinds} from './cars';

const find = (name: string): typeof CarKinds[number] => CarKinds.find(({body}) => body === name);
const before = JSON.stringify(CarKinds);

const wheels = (x: number, y: number, ...zs: [string, number][]): Record<string, number[][]> =>
	Object.fromEntries(zs.flatMap(([name, z]) => [[`${name}l`, [[x, y, z]]], [`${name}r`, [[-x, y, z]]]]));

afterEach(() => {
	JSON.parse(before).forEach((kind: any, i: number) => Object.assign(CarKinds[i], kind));
});

test('a body says its size and where its wheels are, front to rear (#525)', () => {
	applyCarSockets('truck_box', {
		vehicle_footprint: [[-1.1, 0, -3], [1.1, 0, 3]],
		...wheels(0.9, 0.38, ['wheel_r', -1.7], ['wheel_f', 2]),
		wheel_rl_in: [[0.6, 0.38, -1.7]]
	});
	const {width, length, axles} = find('truck_box');

	expect([width, length]).toEqual([2.2, 6]);
	expect(axles.map(({at}) => at)).toEqual([[0.9, 0.38, 2], [0.9, 0.38, -1.7]]);
	expect(axles.map(({inner}) => inner)).toEqual([undefined, 0.6]);
});

test('a wheel is as big as its own file says, and a model that says nothing changes nothing', () => {
	applyCarSockets('sedan_body', {});
	applyCarSockets('sedan_body', {vehicle_footprint: [[0, 0, 0]], wheel_fl: [[0.8, 0.3, 1]]});
	expect(JSON.stringify(CarKinds)).toBe(before);

	applyCarSockets('citycar_body', wheels(0.655, 0.28, ['wheel_f', 1.22], ['wheel_r', -1.2]));
	expect(find('citycar_body').axles[0].size).toBeCloseTo(0.875);
	applyCarSockets('car_wheel_cap', {wheel_radius: [[0, 0, 0], [0, 0.32, 0]]});
	expect(find('citycar_body').axles[1].size).toBeCloseTo(0.875);
});
