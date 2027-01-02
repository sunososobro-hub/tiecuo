/** The road ahead, as `traceRoad` found it: a point every `every` meters, from the world place (x, z) */
export interface RoadAhead {
	x: number;
	z: number;
	scale: number;
	every: number;
	points: [number, number][];
	ways: number[];
	curves: number[];
	halves: number[];
}

/** Meters along it, and to the right of its middle; `askew` radians the nose points to the right of it */
export interface RoadPlace {
	at: number;
	aside: number;
	askew: number;
	half: number;
}

export interface Bend {
	distance: number;
	/** 1 to the right, -1 to the left */
	way: 1 | -1;
	/** m/s */
	speed: number;
	radius: number;
	turn: number;
	length: number;
}

export interface RideHelpState {
	idle: number;
	slowing: number;
	following: number;
}

interface Vehicle {
	maxSpeed: number;
	turnRadius: number;
	grip: number;
	feel?: {tilt?: number; slip?: number};
}

export function traceRoad(
	roads: readonly {points: [number, number][]; half: number; oneway?: boolean}[], x: number, z: number, heading: number, options?: {
		scale?: number; reach?: number; behind?: number; near?: number; every?: number; snap?: number; turn?: number; smooth?: number;
	}
): RoadAhead | null;
export function findOnRoad(road: RoadAhead, x: number, z: number, heading: number): RoadPlace | null;
export function getRoadSpeed(
	road: RoadAhead, place: Pick<RoadPlace, 'at' | 'aside'>, how: {hold: number; brake: number; most?: number; early?: number}, speed?: number
): number;
export function getNextBend(road: RoadAhead, place: Pick<RoadPlace, 'at' | 'aside'>, how: {hold: number; below: number; least?: number}): Bend | null;
export function getSteer(spec: Vehicle, speed: number, curve: number): number;
export function createRideHelp(): RideHelpState;
export function helpRide<Input extends {throttle: number; steer: number; handbrake: boolean}>(
	help: RideHelpState, input: Input, state: {x: number; z: number; heading: number; speed: number}, spec: Vehicle, road: RoadAhead | null, place: RoadPlace | null,
	how: {slow?: {hold: number; brake: number; early?: number}; follow?: number; wait?: number; ease?: number; keep?: number}, seconds: number
): Input;
