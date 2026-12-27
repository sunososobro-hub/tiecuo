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

// A scooter uses a continuously variable transmission: engine speed reacts to the
// throttle before the wheel speed catches up, without stepped gear shifts.
export interface ScooterMix {
	rpm: number;
	idleGain: number;
	driveGain: number;
	idleRate: number;
	driveRate: number;
}

export function stepScooterMix(rpm: number, frame: EngineFrame, maxSpeed: number, seconds: number): ScooterMix {
	const clamp = (value: number): number => Math.max(0, Math.min(1, value));
	const speed = maxSpeed > 0 ? clamp(Math.abs(frame.speed) / maxSpeed) : 0;
	const braking = frame.handbrake || frame.throttle * frame.speed < 0;
	const gas = braking ? 0 : clamp(Math.abs(frame.throttle));
	const target = clamp(Math.max(speed * 0.78, gas * 0.68 + speed * 0.32));
	const next = clamp(rpm + (target - rpm) * (1 - Math.exp(-Math.max(0, seconds) / (target > rpm ? 0.16 : 0.42))));
	const mix = clamp((next - 0.12) / 0.76);
	const level = 0.72 + next * 0.28;

	return {
		rpm: next,
		idleGain: level * Math.cos(mix * Math.PI / 2),
		driveGain: level * Math.sin(mix * Math.PI / 2),
		idleRate: 0.9 + next * 0.55,
		driveRate: 0.72 + next * 0.53
	};
}

/** How dull the world outside is heard from the seat, 0..1. A rider sits in the open */
export function cabinMuffle(kind: EngineKind): number {
	return kind === 'scooter' ? 0 : 0.4;
}

/**
 * How a phone shakes with a motorcycle (#570), as `navigator.vibrate` takes it; null for no shake.
 * Cars and trucks do not shake, and the mute button turns it off with the sound.
 */
export function rideBuzz(kind: EngineKind, event: 'start' | 'crash', quiet: boolean): number[] | null {
	if (kind !== 'scooter' || quiet) {
		return null;
	}

	return event === 'start' ? [40, 60, 90] : [160];
}

/** Aural gearbox only: it follows vehicle motion and never changes the physics. */
export type EngineKind = 'scooter' | 'car' | 'truck';
export interface GearedState {
	rpm: number;
	gear: number;
	/** Seconds remaining for a short transmission power cut. */
	shift: number;
}

export interface GearedMix extends ScooterMix {
	gear: number;
	shift: number;
}

const GearEdges = {
	car: [0.21, 0.4, 0.6, 0.8, 1],
	truck: [0.16, 0.34, 0.53, 0.75, 1]
};

/** Drive and idle layers stay alive, with a brief drop in RPM and level on a gear change. */
export function stepGearedMix(state: GearedState, frame: EngineFrame, maxSpeed: number, seconds: number,
	kind: 'car' | 'truck'): GearedMix {
	const clamp = (value: number): number => Math.max(0, Math.min(1, value));
	const edges = GearEdges[kind];
	const dt = Math.max(0, seconds);
	const speed = maxSpeed > 0 ? clamp(Math.abs(frame.speed) / maxSpeed) : 0;
	const braking = frame.handbrake || frame.throttle * frame.speed < 0;
	const gas = braking ? 0 : clamp(Math.abs(frame.throttle));
	let gear = Math.max(0, Math.min(edges.length - 1, state.gear));
	let shift = Math.max(0, state.shift - dt);
	let rpm = state.rpm;

	if (frame.speed < 0 || speed < 0.02) {
		gear = 0;
		shift = 0;
	} else if (shift === 0) {
		const lower = gear === 0 ? 0 : edges[gear - 1];
		const up = gear < edges.length - 1 && speed > edges[gear];
		const down = gear > 0 && speed < lower - 0.045;

		if (up || down) {
			gear += up ? 1 : -1;
			shift = 0.15;

			if (up) {
				rpm *= 0.7;
			}
		}
	}

	const lower = gear === 0 ? 0 : edges[gear - 1];
	const progress = clamp((speed - lower) / (edges[gear] - lower));
	const rollingRpm = (gear === 0 ? 0 : 0.21) + progress * (gear === 0 ? 0.72 : 0.51);
	const target = clamp(rollingRpm + gas * 0.19);
	const cut = shift > 0;
	const tau = kind === 'truck' ? (target > rpm ? 0.26 : 0.48) : (target > rpm ? 0.15 : 0.34);

	rpm = clamp(rpm + ((cut ? target * 0.72 : target) - rpm) * (1 - Math.exp(-dt / tau)));
	const cross = clamp((rpm - 0.1) / 0.75);
	const level = (0.72 + rpm * 0.23 + gas * 0.05) * (cut ? 0.65 : 1);

	return {
		rpm, gear, shift,
		idleGain: level * Math.cos(cross * Math.PI / 2),
		driveGain: level * Math.sin(cross * Math.PI / 2),
		idleRate: (kind === 'truck' ? 0.85 : 0.9) + rpm * (kind === 'truck' ? 0.45 : 0.7),
		driveRate: (kind === 'truck' ? 0.72 : 0.58) + rpm * (kind === 'truck' ? 0.44 : 0.76)
	};
}
