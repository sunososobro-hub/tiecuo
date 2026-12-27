// Which engine sound a truck or car is heard with, frame by frame (#539). Numbers only; playing them is controls/DriveSounds.ts

export type EngineVoice = 'truck_start' | 'truck_idle_loop' | 'truck_rev' | 'truck_drive_loop' | 'truck_slowdown';

export interface EngineFrame {
	/** Meters per second, under 0 when reversing */
	speed: number;
	/** -1 to 1, as the driver has it */
	throttle: number;
	handbrake: boolean;
}

export interface EngineState {
	voice: EngineVoice;
	/** Seconds the voice has been heard */
	age: number;
}

/** Under this the truck stands, m/s */
const Still = 0.8;
/** 估: under this share of the top speed, pressing on is heard as revving */
const RevBelow = 0.6;
/** A new voice is not given up before this, so that tapping a key does not stutter */
const Hold = 0.35;

/** @param length seconds the one-shot that is heard now lasts */
export function stepEngine(state: EngineState, frame: EngineFrame, maxSpeed: number, seconds: number, length: number): EngineState {
	const age = state.age + seconds;
	const speed = Math.abs(frame.speed);
	const braking = frame.handbrake || frame.throttle * frame.speed < 0;
	const pressing = !braking && Math.abs(frame.throttle) > 0.15;
	const to = (voice: EngineVoice): EngineState => voice === state.voice ? {voice, age} : {voice, age: 0};
	const isOver = age >= length;

	if (state.voice === 'truck_start') {
		return pressing ? to('truck_rev') : to(isOver ? 'truck_idle_loop' : 'truck_start');
	}

	if (age < Hold) {
		return to(state.voice);
	}

	if (pressing) {
		if (state.voice === 'truck_drive_loop') {
			return to(state.voice);
		}

		if (state.voice === 'truck_rev') {
			return to(isOver ? 'truck_drive_loop' : 'truck_rev');
		}

		return to(speed < maxSpeed * RevBelow ? 'truck_rev' : 'truck_drive_loop');
	}

	if (speed < Still) {
		return to('truck_idle_loop');
	}

	if (state.voice === 'truck_slowdown') {
		return to(isOver ? 'truck_idle_loop' : 'truck_slowdown');
	}

	// rolling on after the slowing down was heard out: the idle stays until the throttle is pressed again
	return to(state.voice === 'truck_idle_loop' ? 'truck_idle_loop' : 'truck_slowdown');
}

/** The sound of a knock at this speed, or null for a mere touch */
export function crashSound(hit: number): 'crash_guardrail' | 'crash_heavy' | null {
	return hit > 8 ? 'crash_heavy' : hit > 2.5 ? 'crash_guardrail' : null;
}
