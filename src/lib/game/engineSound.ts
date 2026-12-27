import '../../../partmoor/engine/engine.js';

// Which engine sound a truck or car is heard with, frame by frame (#539). Numbers only; playing them is controls/DriveSounds.ts

interface PartmoorEngine {
	stepCvtEngine(rpm: number, frame: EngineFrame, maxSpeed: number, seconds: number, spec: object): ScooterMix;
	stepGearedEngine(state: GearedState, frame: EngineFrame, maxSpeed: number, seconds: number, spec: object): GearedMix;
}

const partmoor = (): PartmoorEngine => (globalThis as unknown as {Partmoor: PartmoorEngine}).Partmoor;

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
	return partmoor().stepCvtEngine(rpm, frame, maxSpeed, seconds, ScooterSpec);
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

/** How each engine is heard (#570); the working of it is partmoor's `engine` */
const ScooterSpec = {rise: 0.16, fall: 0.42, idleRate: [0.9, 0.55], driveRate: [0.72, 0.53]};
const GearedSpecs = {
	car: {edges: [0.21, 0.4, 0.6, 0.8, 1], shift: 0.15, drop: 0.7, rise: 0.15, fall: 0.34, idleRate: [0.9, 0.7], driveRate: [0.58, 0.76]},
	truck: {edges: [0.16, 0.34, 0.53, 0.75, 1], shift: 0.15, drop: 0.7, rise: 0.26, fall: 0.48, idleRate: [0.85, 0.45], driveRate: [0.72, 0.44]}
};

/** Drive and idle layers stay alive, with a brief drop in RPM and level on a gear change. */
export function stepGearedMix(state: GearedState, frame: EngineFrame, maxSpeed: number, seconds: number,
	kind: 'car' | 'truck'): GearedMix {
	return partmoor().stepGearedEngine(state, frame, maxSpeed, seconds, GearedSpecs[kind]);
}
