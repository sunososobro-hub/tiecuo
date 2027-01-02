import '../../../partmoor/bends/bends.js';
import {createDriveState, DriveInput, DriveState, stepDrive, VehicleSpec} from './drive';
import {getGroundSpec, getLaunchSpec, isThrown} from './driveFeel';
import getVehicleSpec from './specs';
import RideGuide from './rideGuide';
import {applyRideHelp, HelpLevel} from '~/lib/game/rideHelp';
import {applyTuning} from '~/lib/game/tuning';
import type {RoadLine} from '~/lib/game/traffic';
import * as config from '~/resources/config.json';

beforeEach(() => {
	applyTuning(config.tuning);
	applyRideHelp(config.rideHelp);
});

/** [metres, radius (to the right positive, 0 straight)] one after the other */
function draw(pieces: [number, number][]): [number, number][] {
	const points: [number, number][] = [[0, 0]];
	let [x, z, heading] = [0, 0, 0];

	for (const [long, radius] of pieces) {
		for (let at = 0; at < long; at += 4) {
			heading -= radius ? 4 / radius : 0;
			x += Math.sin(heading) * 4;
			z += Math.cos(heading) * 4;
			points.push([x, z]);
		}
	}

	return points;
}

const Mountain = draw([[120, 0], [60, 24], [20, 0], [60, -24], [60, 0], [44, 14], [20, 0], [44, -14], [160, 0]]);
// in two pieces, as the edge of a tile cuts them
const Roads: RoadLine[] = [Mountain.slice(0, 50), Mountain.slice(49)].map(points => ({points, half: 3.2, oneway: false, rank: 3}));

/** W held and nothing else. @returns how far from the middle at most */
function ride(level: HelpLevel): {aside: number; guide: RideGuide; state: DriveState; isSignSeen: boolean} {
	const spec = getVehicleSpec('moto', 0);
	const state = createDriveState({x: -1.1, z: 2, heading: 0});
	const guide = new RideGuide(() => Roads, 1);
	const end = Mountain[Mountain.length - 1];
	let [aside, isSignSeen] = [0, false];

	guide.level = level;

	for (let i = 0; i < 90 * 60 && aside < 20 && Math.hypot(state.x - end[0], state.z - end[1]) > 20; i++) {
		const input = guide.step({throttle: 1, steer: 0, handbrake: false}, state, spec, 1 / 60);

		stepDrive(state, input, getLaunchSpec(spec, state, input), 1 / 60, 1, () => 0);
		isSignSeen ||= guide.sign !== null;
		aside = Math.max(aside, Math.min(...Mountain.map(([x, z]) => Math.hypot(x - state.x, z - state.z))));
	}

	return {aside, guide, state, isSignSeen};
}

test('with the easy help W alone gets through the bends of a mountain road (#1408)', () => {
	const {aside, isSignSeen} = ride('easy');

	// the points of the road are four metres apart
	expect(aside).toBeLessThan(Math.hypot(2, 3.2));
	expect(isSignSeen).toBe(true);
});

test('the standard one only shows the sign, the hard one not even that', () => {
	expect(ride('standard')).toMatchObject({isSignSeen: true});
	expect(ride('standard').aside).toBeGreaterThan(10);
	expect(ride('hard')).toMatchObject({isSignSeen: false});
});

test('the camera stays over the road while the wheels do', () => {
	const guide = new RideGuide(() => Roads, 1);
	const spec = getVehicleSpec('moto', 0);
	const input: DriveInput = {throttle: 0, steer: 0, handbrake: false};

	guide.step(input, {...createDriveState({x: -1, z: 60, heading: 0}), speed: 10}, spec, 1 / 60);

	const [x, z] = guide.keepCamera(-5, 56);

	expect(x).toBeCloseTo(-2.9, 1);
	expect(z).toBeCloseTo(56, 1);
	expect(guide.keepCamera(-1, 56)).toEqual([-1, 56]);
	// looked at from far beside, and off the road: as it is
	expect(guide.keepCamera(-12, 56)).toEqual([-12, 56]);
	guide.step(input, {...createDriveState({x: -6, z: 60, heading: 0}), speed: 10}, spec, 1 / 60);
	expect(guide.keepCamera(-6, 56)).toEqual([-6, 56]);
});

test('from one side to the other in 0.7 seconds at 70 km/h', () => {
	const spec: VehicleSpec = getVehicleSpec('moto', 0);
	const state = {...createDriveState({x: 0, z: 0, heading: 0}), speed: 70 / 3.6};
	const hold = (steer: number): void => {
		stepDrive(state, {throttle: 0, steer, handbrake: false}, spec, 1 / 60, 1, () => 0);
		state.speed = 70 / 3.6;
	};

	for (let i = 0; i < 120; i++) {
		hold(-1);
	}

	const over = -state.lean * 0.9;
	let seconds = 0;

	for (; state.lean < over && seconds < 3; seconds += 1 / 60) {
		hold(1);
	}

	expect(seconds).toBeLessThan(0.75);
	// it still has weight
	expect(seconds).toBeGreaterThan(0.5);
});

test('grass takes the speed away before anybody falls; a tree throws the rider off from `crashAt` on', () => {
	const spec = getVehicleSpec('moto', 0);
	const state = {...createDriveState({x: 0, z: 0, heading: 0}), speed: 22};
	const input = {throttle: 1, steer: 0, handbrake: false};

	for (let i = 0; i < 180; i++) {
		const ground = getGroundSpec(spec, true);

		stepDrive(state, input, getLaunchSpec(ground, state, input), 1 / 60, 1, () => 0);
	}

	expect(state.speed).toBeLessThan(13);
	expect(isThrown(spec, 8.5)).toBe(false);
	expect(isThrown(spec, 9)).toBe(true);
	// the scooter as it was
	expect(isThrown(getVehicleSpec('scooter', 0), 7)).toBe(true);
	expect(getGroundSpec(getVehicleSpec('car', 0), true)).toEqual(getVehicleSpec('car', 0));
});
