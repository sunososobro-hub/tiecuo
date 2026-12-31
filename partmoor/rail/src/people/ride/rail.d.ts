// The types of rail.js, this game's own: the part itself is partmoor's and is not changed here

export interface RailPoint {x: number; y?: number; z: number; distance?: number}
export interface RailPath {closed: boolean; start: number; length: number; at(distance: number, out?: object): {x: number; y: number; z: number; heading: number}}
export interface RailState {distance: number; speed: number; held: boolean; leaving: number}
export interface RailSpec {
	maxSpeed?: number; acceleration?: number; braking?: number; drag?: number; loop?: boolean;
	length?: number; spacing?: number; wheelbase?: number; cars?: number; coupling?: number;
}

export function createRailPath(THREE: object, points: RailPoint[], opts?: {closed?: boolean}): RailPath;
export function createRailState(opts?: {distance?: number; speed?: number}): RailState;
export function fitRail(path: RailPath, distance: number, spec?: RailSpec): number;
export function stepRail(state: RailState, input: {go?: boolean; brake?: boolean; reverse?: boolean}, path: RailPath, spec?: RailSpec, seconds?: number): RailState;
export function placeRail(path: RailPath, distance: number, spec?: RailSpec, car?: number): {x: number; y: number; z: number; heading: number; pitch: number};
