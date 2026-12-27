import {crashSound, EngineState, stepEngine} from "./engineSound";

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
