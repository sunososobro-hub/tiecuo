export type RoutePoint = [number, number];

export interface RoadNet {
	size: number;
	version: number;
}

export interface RouteRoad {
	points: RoutePoint[];
	oneway?: boolean;
	cost?: number;
	name?: string;
}

export interface Route {
	points: RoutePoint[];
	ats: number[];
	length: number;
	before: number;
	after: number;
	names: (string | null)[];
	to: {x: number; z: number};
}

export interface RoutePlace {
	at: number;
	left: number;
	aside: number;
	x: number;
	z: number;
	i: number;
}

export function createRoadNet(options?: {scale?: number; join?: number}): RoadNet;
export function addRoads(net: RoadNet, key: string, roads: RouteRoad[]): void;
export function removeRoads(net: RoadNet, key: string): void;
export function clipRoad(points: RoutePoint[], box: {left: number; right: number; top: number; bottom: number}): RoutePoint[][];
export function findRoute(net: RoadNet, from: {x: number; z: number}, to: {x: number; z: number}, options?: {
	reach?: number; off?: number; heading?: number | null; turnBack?: number; isClosed?: (a: RoutePoint, b: RoutePoint) => boolean; most?: number;
}): Route | null;
export function followRoute(route: Route, x: number, z: number, last?: {at: number} | null): RoutePlace;
export function aheadOn(route: Route, at: number): {x: number; z: number; i: number};
export function restOfRoute(route: Route, place: {x: number; z: number; i: number}): RoutePoint[];
export function nextTurn(route: Route, place: {at: number; i: number}, options?: {least?: number; over?: number}): {
	distance: number; turn: number; x: number; z: number; name: string | null;
} | null;
