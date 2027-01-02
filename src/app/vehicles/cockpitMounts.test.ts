import * as fs from 'fs';
import parseGLB from "~/app/objects/models/parseGLB";
import {applyCockpitSockets, BikeCockpit, CarCockpit, CockpitMounts} from "~/app/vehicles/cockpitMounts";
import getVehicleSpec, {SteeringWheels} from "~/app/vehicles/specs";
import {CarKinds} from "~/lib/game/cars";

const copy = (mounts: CockpitMounts): CockpitMounts => JSON.parse(JSON.stringify(mounts));
const read = (file: string): Record<string, number[][]> =>
	parseGLB(new Uint8Array(fs.readFileSync(`src/resources/library/${file}.glb`)).buffer).sockets;
const Known: [string, CockpitMounts, string[]][] = [
	['offroad_cockpit', copy(CarCockpit), ['view_driver', 'steer_axis', 'wiper_l_axis', 'wiper_r_axis', 'vehicle_footprint']],
	['moto_cockpit', copy(BikeCockpit), ['view_driver', 'steer_axis']]
];

test.each(Known)('%s says what the game knew before the models did, so the picture is the same', (file, known, names) => {
	const sockets = read(file);
	const mounts = copy(known);

	expect(Object.keys(sockets)).toEqual(expect.arrayContaining(names));
	applyCockpitSockets(mounts, sockets);
	expect(mounts.eye).toEqual(known.eye);
	expect(mounts.width).toBeCloseTo(known.width, 6);
	expect(Object.keys(mounts.wipers)).toEqual(Object.keys(known.wipers));

	// the front of the motorcycle always said its axis: the one known here is only for a file that does not
	const turnings = file === 'moto_cockpit' ? [] : [[mounts.steering, known.steering], ...Object.keys(known.wipers).map(key => [mounts.wipers[key], known.wipers[key]])];

	for (const [is, was] of turnings) {
		// half a millimetre, and a tenth of a degree
		is.at.forEach((value, k) => expect(Math.abs(value - was.at[k])).toBeLessThan(0.0006));
		is.axis.forEach((value, k) => expect(Math.abs(value - was.axis[k])).toBeLessThan(0.001));
	}
});

test('what a model leaves out or writes wrong stays as it was', () => {
	const mounts = copy(CarCockpit);

	applyCockpitSockets(mounts);
	applyCockpitSockets(mounts, {});
	applyCockpitSockets(mounts, {
		view_driver: [[0, NaN, 0]], steer_axis: [[0, 1, 0], [0, 1, 0]], wiper_l_axis: [[0, 1, 0]], vehicle_footprint: [[1, 0, 1], [-1, 0, -1]]
	});
	expect(mounts).toEqual(copy(CarCockpit));

	applyCockpitSockets(mounts, {wiper_axis: [[0, 1.2, 0.6], [0, 0.2, 0.6]]});
	expect(mounts.wipers.wiper).toEqual({at: [0, 1.2, 0.6], axis: [0, 1, 0]});
	expect(mounts.eye).toEqual(CarCockpit.eye);
});

test('the eyes of a car are as far from its own steering wheel as the cockpit says, also when that comes after one got in', () => {
	const before = copy(CarCockpit);
	const kind = CarKinds.findIndex(({body}) => body === 'sedan_body');
	const {eye} = getVehicleSpec('car', kind);
	const [up, forward] = SteeringWheels.sedan_body;

	expect([eye.left, eye.up - up, eye.forward - forward].map(value => Number(value.toFixed(6)))).toEqual([0.38, 0.315, -0.725]);
	applyCockpitSockets(CarCockpit, {view_driver: [[0.36, 1.5, -0.7]]});
	expect(eye.up - up).toBeCloseTo(0.385);
	expect(eye.forward - forward).toBeCloseTo(-0.775);
	Object.assign(CarCockpit, before);
});
