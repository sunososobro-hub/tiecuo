import {createDriveState, Depth, DriveState, stepDrive, VehicleSpec} from './drive';
import {getGroundSpec, getHorizon, getLaunchSpec, isMotorcycle, isThrown} from './driveFeel';
import getVehicleSpec, {getVehicleEngineKind} from './specs';
import {applyTuning, Tuning} from '~/lib/game/tuning';

afterEach(() => applyTuning());
applyTuning();

const Free: Depth = () => 0;
const start = (speed: number = 0): DriveState => ({...createDriveState({x: 0, z: 0, heading: 0}), speed});

function run(state: DriveState, spec: VehicleSpec, throttle: number, steer: number, seconds: number, each?: (at: number) => boolean | void): void {
	for (let i = 0; i < seconds * 60; i++) {
		const input = {throttle, steer, handbrake: false};

		stepDrive(state, input, getLaunchSpec(spec, state, input), 1 / 60, 1, Free);

		if (each?.(i / 60)) {
			return;
		}
	}
}

test('the motorcycle is a vehicle of its own, and the scooter stays as it was (#1335)', () => {
	const moto = getVehicleSpec('moto', 0);
	const scooter = getVehicleSpec('scooter', 0);

	expect(isMotorcycle(moto)).toBe(true);
	expect(isMotorcycle(scooter)).toBe(false);
	expect(scooter).toMatchObject({maxSpeed: 14, acceleration: 5, braking: 9, grip: 7.5, lean: 0.35, turnRadius: 2});
	expect(getVehicleEngineKind('moto', 0)).toBe('moto');
	expect(isThrown(moto, Tuning.moto.crashAt)).toBe(true);
});

test('its numbers come from config.json', () => {
	applyTuning({moto: {topSpeed: 20, leanMost: 30, grip: 999}});
	const spec = getVehicleSpec('moto', 0);

	expect(spec.maxSpeed).toBe(20);
	expect(spec.feel.tilt).toBeCloseTo(Math.PI / 6);
	// out of range: the usual one
	expect(spec.grip).toBe(9.5);
});

test('a hundred in about four seconds, then its top speed', () => {
	const spec = getVehicleSpec('moto', 0);
	const state = start();
	let hundred = 0;

	run(state, spec, 1, 0, 9, at => {
		hundred = hundred || state.speed < 100 / 3.6 ? hundred : at;
	});

	expect(hundred).toBeGreaterThan(3.6);
	expect(hundred).toBeLessThan(4.6);
	expect(state.speed).toBeCloseTo(33, 1);
	run(state, spec, -1, 0, 3.3);
	expect(state.speed).toBeLessThan(1);
});

test('leans 45 degrees at most, before it turns; the brake in a bend is no slide', () => {
	const spec = getVehicleSpec('moto', 0);
	const state = start(18);
	let most = 0;

	run(state, spec, 0.5, 1, 1.5, () => {
		most = Math.max(most, state.lean);
	});
	expect(most * 180 / Math.PI).toBeGreaterThan(36);
	expect(most * 180 / Math.PI).toBeLessThan(47);

	let apart = 0;
	run(state, spec, -1, 1, 0.8, () => {
		apart = Math.max(apart, Math.abs(Math.atan2(state.slide, state.speed)));
	});
	expect(apart).toBeLessThan(0.2);
});

test('beside the road it holds less and runs wider', () => {
	const spec = getVehicleSpec('moto', 0);
	const [on, off] = [start(15), start(15)];
	// as fast as on it: that it also slows down is in rideGuide.test.ts
	const rough = {...getGroundSpec(spec, true), maxSpeed: spec.maxSpeed, drag: spec.drag};

	expect(getGroundSpec(spec, false)).toBe(spec);
	expect(getGroundSpec(getVehicleSpec('car', 0), true)).toEqual(getVehicleSpec('car', 0));
	run(on, spec, 0.45, 1, 2);
	run(off, rough, 0.45, 1, 2);
	expect(Math.abs(off.heading)).toBeLessThan(Math.abs(on.heading) * 0.85);
});

test('the horizon leans with a motorcycle in both views, with a scooter only from the saddle, with a car never', () => {
	const moto = getVehicleSpec('moto', 0);

	expect(getHorizon(moto, 0.7, false)).toBeCloseTo(0.315);
	expect(getHorizon(moto, 0.7, true)).toBeCloseTo(0.105);
	expect(getHorizon(getVehicleSpec('scooter', 0), 0.5, false)).toBeCloseTo(0.15);
	expect(getHorizon(getVehicleSpec('scooter', 0), 0.5, true)).toBe(0);
	expect(getHorizon(getVehicleSpec('car', 0), 0.5, false)).toBe(0);
});
