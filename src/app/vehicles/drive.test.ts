import {
	createDriveState, Depth, DriveInput, findVehicle, getDistanceToVehicle, getDriveInput, getExitSpot, stepDrive, VehicleSpec
} from './drive';

const Car: VehicleSpec = {
	length: 4.6, width: 1.8, maxSpeed: 16, reverseSpeed: 4, acceleration: 4, braking: 10, drag: 1.5, turnRadius: 5, grip: 6,
	lean: 0, eye: {left: 0.4, up: 1.2, forward: 0}, chase: {back: 8, up: 2}
};
const Free: Depth = (): number => 0;
const input = (throttle: number, steer: number = 0, handbrake: boolean = false): DriveInput => ({throttle, steer, handbrake});

function run(state: ReturnType<typeof createDriveState>, by: DriveInput, seconds: number, depth: Depth = Free, spec = Car): void {
	for (let i = 0; i < seconds * 60; i++) {
		stepDrive(state, by, spec, 1 / 60, 1, depth);
	}
}

describe('driving', () => {
	it('speeds up to its top speed and straight ahead', () => {
		const state = createDriveState({x: 0, z: 0, heading: 0});
		run(state, input(1), 10);

		expect(state.speed).toBeCloseTo(16);
		expect(state.z).toBeGreaterThan(100);
		expect(state.x).toBeCloseTo(0);
		expect(state.run).toBeCloseTo(state.z);
	});

	it('turns right to -x when heading to +z', () => {
		const state = createDriveState({x: 0, z: 0, heading: 0});
		run(state, input(1, 1), 1);

		expect(state.x).toBeLessThan(0);
		expect(state.heading).toBeLessThan(0);
	});

	it('brakes, then backs up, and rolls to a stop', () => {
		const state = createDriveState({x: 0, z: 0, heading: 0});
		run(state, input(1), 2);
		run(state, input(-1), 3);
		expect(state.speed).toBeCloseTo(-4);

		run(state, input(0), 5);
		expect(state.speed).toBe(0);
	});

	it('stops at a wall without getting into it, and can back away', () => {
		const wall = (_: number, z: number, radius: number): number => Math.max(0, z + radius - 20);
		const state = createDriveState({x: 0, z: 0, heading: 0});
		run(state, input(1), 8, wall);

		expect(state.speed).toBe(0);
		// the nose is at the wall, give or take one step
		expect(state.z + Car.length / 2).toBeLessThanOrEqual(20.01);
		expect(state.z + Car.length / 2).toBeGreaterThan(19.5);

		const before = state.z;
		run(state, input(-1), 2, wall);
		expect(state.z).toBeLessThan(before - 2);
	});

	it('gets out of a wall it starts in', () => {
		const wall = (_: number, z: number, radius: number): number => Math.max(0, z + radius - 2);
		const state = createDriveState({x: 0, z: 0, heading: 0});
		run(state, input(-1), 2, wall);

		expect(state.z).toBeLessThan(-2);
	});

	it('counts in units of the world', () => {
		const a = createDriveState({x: 0, z: 0, heading: 0});
		const b = createDriveState({x: 0, z: 0, heading: 0});

		for (let i = 0; i < 120; i++) {
			stepDrive(a, input(1), Car, 1 / 60, 1, Free);
			stepDrive(b, input(1), Car, 1 / 60, 2, Free);
		}

		expect(b.z).toBeCloseTo(a.z * 2);
		expect(b.run).toBeCloseTo(a.run);
	});

	it('leans only on two wheels', () => {
		const bike = {...Car, lean: 0.4};
		const state = createDriveState({x: 0, z: 0, heading: 0});
		run(state, input(1, 1), 3, Free, bike);
		expect(state.lean).toBeGreaterThan(0.3);

		const car = createDriveState({x: 0, z: 0, heading: 0});
		run(car, input(1, 1), 3);
		expect(car.lean).toBe(0);
	});
});

describe('getting in and out', () => {
	const at = {pose: {x: 10, z: 0, heading: Math.PI / 2}, spec: Car};

	it('measures to the side of the vehicle, turned as it stands', () => {
		// heading to +x: long along x
		expect(getDistanceToVehicle(at.pose, Car, 13, 0, 1)).toBeCloseTo(0.7);
		expect(getDistanceToVehicle(at.pose, Car, 10, 2, 1)).toBeCloseTo(1.1);
		expect(getDistanceToVehicle(at.pose, Car, 11, 0.5, 1)).toBe(0);
	});

	it('finds the nearest within reach', () => {
		const other = {pose: {x: 20, z: 0, heading: 0}, spec: Car};

		expect(findVehicle([at, other], 14, 0, 2, 1)).toBe(at);
		expect(findVehicle([at, other], 18, 0, 2, 1)).toBe(other);
		expect(findVehicle([at, other], 16, 5, 2, 1)).toBeNull();
	});

	it('steps out on the left, or where there is room', () => {
		const pose = {x: 0, z: 0, heading: 0};

		// heading +z, the left is +x
		expect(getExitSpot(pose, Car, 0.4, 1, () => true)[0]).toBeGreaterThan(Car.width / 2 + 0.4);
		expect(getExitSpot(pose, Car, 0.4, 1, x => x < 0)[0]).toBeLessThan(0);
		expect(getExitSpot(pose, Car, 0.4, 1, () => false)).toBeNull();
	});

	it('reads keys and the thumb the same way', () => {
		expect(getDriveInput(new Set(['KeyW', 'KeyA', 'Space']))).toEqual({throttle: 1, steer: -1, handbrake: true});
		expect(getDriveInput(new Set(), 0.5, -1)).toEqual({throttle: -1, steer: 0.5, handbrake: false});
	});
});
