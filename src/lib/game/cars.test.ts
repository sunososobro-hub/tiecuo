import * as fs from 'fs';
import * as path from 'path';
import {applyCarSockets, CarKinds} from './cars';

const Copies = path.join(__dirname, '../../resources/library/cars');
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

// the copies that ship with the game are the library's own files: what they say moves nothing
test('the real models agree with the numbers above: no car changes size, no wheel moves', () => {
	const files = fs.readdirSync(Copies).filter(file => file.endsWith('_far.glb'));

	for (const file of files) {
		const data = fs.readFileSync(path.join(Copies, file));
		const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());

		applyCarSockets(file.replace('_far.glb', ''), Object.assign({}, ...json.nodes.map((node: any) => node.extras?.sockets)));
	}

	expect(files.length).toBeGreaterThanOrEqual(CarKinds.length);

	for (const [i, {length, width, axles}] of (JSON.parse(before) as typeof CarKinds).entries()) {
		expect(CarKinds[i].length).toBeCloseTo(length, 2);
		expect(CarKinds[i].width).toBeCloseTo(width, 2);
		CarKinds[i].axles.forEach((axle, j) => {
			expect(axle.at).toEqual(axles[j].at);
			expect(axle.inner).toBe(axles[j].inner ?? undefined);
			expect(Math.abs((axle.size ?? 1) - (axles[j].size ?? 1))).toBeLessThan(0.006);
		});
	}
});
