import {cabinMuffle, crashSound, EngineState, stepEngine, stepScooterMix, stepGearedMix, stepMotoMix, rideBuzz, MotoMix} from "./engineSound";

const run = (state: EngineState, speed: number, throttle: number, seconds: number): EngineState => {
	for (let t = 0; t < seconds; t += 0.1) {
		state = stepEngine(state, {speed, throttle, handbrake: false}, 17, 0.1, 1.5);
	}

	return state;
};

it('goes start, idle, rev, drive, slowdown, idle', () => {
	let state = run({voice: 'truck_start', age: 0}, 0, 0, 2);
	expect(state.voice).toBe('truck_idle_loop');
	state = run(state, 3, 1, 0.5);
	expect(state.voice).toBe('truck_rev');
	state = run(state, 14, 1, 2);
	expect(state.voice).toBe('truck_drive_loop');
	state = run(state, 10, 0, 0.5);
	expect(state.voice).toBe('truck_slowdown');
	state = run(state, 0, 0, 1);
	expect(state.voice).toBe('truck_idle_loop');
});

it('is silent about a mere touch', () => {
	expect(crashSound(1)).toBeNull();
	expect(crashSound(4)).toBe('crash_guardrail');
	expect(crashSound(12)).toBe('crash_heavy');
});

it('revs a scooter at rest before speed catches up, without a gear shift', () => {
	const idle = stepScooterMix(0, {speed: 0, throttle: 0, handbrake: false}, 17, 1);
	const rev = stepScooterMix(idle.rpm, {speed: 0, throttle: 1, handbrake: false}, 17, 0.3);
	const fast = stepScooterMix(rev.rpm, {speed: 17, throttle: 1, handbrake: false}, 17, 2);

	expect(idle.driveGain).toBe(0);
	expect(rev.rpm).toBeGreaterThan(0.5);
	expect(rev.driveGain).toBeGreaterThan(idle.driveGain);
	expect(fast.rpm).toBeGreaterThan(rev.rpm);
	expect(fast.driveRate).toBeGreaterThan(rev.driveRate);
	expect(fast.idleGain).toBeLessThan(rev.idleGain);
});

it('coasts down smoothly, releases rpm when braking, and handles reverse', () => {
	const forward = stepScooterMix(0, {speed: 6, throttle: 1, handbrake: false}, 17, 1);
	const reverse = stepScooterMix(0, {speed: -6, throttle: -1, handbrake: false}, 17, 1);
	const brake = stepScooterMix(forward.rpm, {speed: 6, throttle: -1, handbrake: false}, 17, 0.4);
	const stop = stepScooterMix(brake.rpm, {speed: 0, throttle: 0, handbrake: false}, 17, 3);

	expect(reverse).toEqual(forward);
	expect(brake.rpm).toBeLessThan(forward.rpm);
	expect(stop.rpm).toBeLessThan(0.01);
	expect(stop.driveGain).toBe(0);
});

it('keeps mixer levels bounded and is independent of update rate', () => {
	const frame = {speed: 8, throttle: 0.8, handbrake: false};
	const whole = stepScooterMix(0, frame, 17, 1);
	let split = stepScooterMix(0, frame, 17, 0.01);

	for (let i = 1; i < 100; i++) {
		split = stepScooterMix(split.rpm, frame, 17, 0.01);
	}

	expect(split.rpm).toBeCloseTo(whole.rpm, 8);
	expect(whole.idleGain ** 2 + whole.driveGain ** 2).toBeLessThanOrEqual(1);
	expect(stepScooterMix(0, {speed: 0, throttle: 0, handbrake: true}, 0, 0).driveRate).toBeGreaterThan(0);
});

it('shifts a car up with a short RPM and volume drop then recovers', () => {
	const before = stepGearedMix({rpm: 0.8, gear: 0, shift: 0}, {speed: 3.5, throttle: 1, handbrake: false}, 17, 0.02, 'car');
	const shifted = stepGearedMix(before, {speed: 3.8, throttle: 1, handbrake: false}, 17, 0.02, 'car');
	const after = stepGearedMix(shifted, {speed: 5, throttle: 1, handbrake: false}, 17, 0.5, 'car');

	expect(shifted.gear).toBe(1);
	expect(shifted.rpm).toBeLessThan(before.rpm * 0.85);
	expect(shifted.shift).toBeGreaterThan(0);
	expect(after.shift).toBe(0);
	expect(after.driveGain).toBeGreaterThan(shifted.driveGain);
});

it('does not hunt between gears near a threshold and returns to first gear at rest or reverse', () => {
	const state = {rpm: 0.5, gear: 1, shift: 0};
	const near = stepGearedMix(state, {speed: 3.5, throttle: 0, handbrake: false}, 17, 0.3, 'car');
	const low = stepGearedMix(near, {speed: 1.8, throttle: 0, handbrake: true}, 17, 0.3, 'car');

	expect(near.gear).toBe(1);
	expect(low.gear).toBe(0);
	expect(stepGearedMix(state, {speed: -2, throttle: -1, handbrake: false}, 17, 1, 'truck').gear).toBe(0);
	expect(stepGearedMix(state, {speed: 0, throttle: 0, handbrake: false}, 17, 1, 'truck').gear).toBe(0);
});

it('gives small cars and trucks different gearing and audio pitch', () => {
	const state = {rpm: 0, gear: 0, shift: 0};
	const frame = {speed: 3.1, throttle: 1, handbrake: false};
	const car = stepGearedMix(state, frame, 17, 0.1, 'car');
	const truck = stepGearedMix(state, frame, 17, 0.1, 'truck');
	expect(car.gear).toBe(0);
	expect(truck.gear).toBe(1);
	expect(car.idleRate).not.toBe(truck.idleRate);
	for (const mix of [car, truck]) {
		expect(mix.idleGain ** 2 + mix.driveGain ** 2).toBeLessThanOrEqual(1);
	}
});

test('the world is dulled from inside a car or truck, not on a scooter', () => {
	expect(cabinMuffle('car')).toBeGreaterThan(0);
	expect(cabinMuffle('truck')).toBeLessThan(1);
	expect(cabinMuffle('scooter')).toBe(0);
});

it('shakes the phone for a motorcycle only, and not when muted', () => {
	expect(rideBuzz('scooter', 'start', false)).toEqual([40, 60, 90]);
	expect(rideBuzz('scooter', 'crash', false)).toEqual([160]);
	expect(rideBuzz('car', 'crash', false)).toBeNull();
	expect(rideBuzz('scooter', 'crash', true)).toBeNull();
});

it('takes a motorcycle through its gears: the revs drop at every change, and only neighbouring loops are heard (#1335)', () => {
	let state: MotoMix = {rpm: 0, gear: 0, shift: 0, loops: [], shot: null, isOpen: false};
	let changes = 0;
	const highest: number[] = [];

	for (let t = 0; t < 8; t += 1 / 60) {
		const before = state;
		state = stepMotoMix(state, {speed: Math.min(33, t * 5), throttle: 1, handbrake: false}, 33, 1 / 60);
		expect(state.loops.filter(({gain}) => gain > 0.001).length).toBeLessThanOrEqual(2);
		expect(state.shot).toBeNull();

		if (state.gear > before.gear) {
			changes++;
			highest.push(before.rpm);
			expect(state.rpm).toBeLessThan(before.rpm * 0.85);
		}
	}

	expect(changes).toBe(5);
	expect(Math.min(...highest)).toBeGreaterThan(0.7);
	// at full speed it is the fastest recording that is heard
	expect(state.loops[3].gain).toBeGreaterThan(state.loops[2].gain);
});

it('bangs once when the throttle is let go at high revs, and blips going down a gear', () => {
	let state: MotoMix = {rpm: 0, gear: 0, shift: 0, loops: [], shot: null, isOpen: false};
	const ride = (speed: number, throttle: number, seconds: number): (string | null)[] => Array.from({length: seconds * 60}, () => {
		state = stepMotoMix(state, {speed, throttle, handbrake: false}, 33, 1 / 60);

		return state.shot;
	}).filter(Boolean);

	expect(ride(27, 1, 3)).toEqual([]);
	expect(ride(26, 0, 1)).toEqual(['overrun']);
	expect(ride(12, -1, 2).filter(shot => shot === 'blip').length).toBeGreaterThan(1);
	expect(ride(1, 0, 2)).not.toContain('overrun');
	expect(rideBuzz('moto', 'crash', false)).not.toBeNull();
	expect(cabinMuffle('moto')).toBe(0);
});
