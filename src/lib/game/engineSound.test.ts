import {crashSound, EngineState, stepEngine, stepScooterMix} from "./engineSound";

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
