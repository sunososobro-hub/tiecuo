// The player's own vehicle (#1401): where it is when one has lost it, calling it back, and where it comes to lie after a
// crash. Numbers are `ownRide` of src/resources/config.json. Positions are map units, no drawing here.
// 自己寫 ownRide：沿路找空位要這款遊戲的路網（`Lane`），哪個模式能叫車也只有這裡有；倒下滑行用 partmoor `drive` 的 stepFallen

import type {Lane, Placed, Vehicle} from "./traffic";
import {createMoto, createOwnCar, createScooter} from "./traffic";
import type {GameMode} from "./mode";
import {CarKinds} from "./cars";

export type RideKind = Vehicle['type'];

export const RideNames: Record<RideKind, string> = {moto: '重機', scooter: '機車', car: '汽車'};

const isKind = (value: unknown): value is RideKind => typeof value === 'string' && value in RideNames;

const Usual = {
	/** Ways of playing in which a vehicle comes when it is called; `debug` is the test game */
	callIn: ['relax', 'race', 'debug'] as string[],
	/** Which ones, in this order. The first comes to who has none yet */
	kinds: ['moto', 'scooter', 'car'] as RideKind[],
	/** Seconds between two calls, and how far off the road may be, metres */
	rest: 3,
	reach: 150,
	/** From how far off it is pointed out, and no farther than that, metres */
	findFrom: 3,
	findTo: 3000,
	/** A vehicle sliding on its side goes no farther from the road than this, metres, and down no steeper land (height over length) */
	slideOff: 2,
	slideSteep: 0.6
};

export const OwnRide: typeof Usual = {...Usual};

/** "ownRide" of config.json. What makes no sense stays as it is */
export function applyOwnRide(raw?: unknown): void {
	const given = (raw ?? {}) as Record<string, unknown>;
	const numbers = ['rest', 'reach', 'findFrom', 'findTo', 'slideOff', 'slideSteep'] as const;

	Object.assign(OwnRide, Usual);

	for (const name of numbers) {
		const value = given[name];

		if (typeof value === 'number' && value >= 0 && value <= 100000) {
			OwnRide[name] = value;
		}
	}

	if (Array.isArray(given.callIn)) {
		OwnRide.callIn = given.callIn.map(String);
	}

	if (Array.isArray(given.kinds) && given.kinds.some(isKind)) {
		OwnRide.kinds = given.kinds.filter(isKind);
	}
}

/** The dead do not wait for a car out of nowhere: only where the config says so, and never for one of them */
export const canCall = (mode: GameMode, isDebug: boolean): boolean =>
	OwnRide.callIn.includes(mode) || isDebug && mode === 'zombie' && OwnRide.callIn.includes('debug');

/** After this kind comes the next of the list */
export const nextKind = (kind: RideKind): RideKind => OwnRide.kinds[(OwnRide.kinds.indexOf(kind) + 1) % OwnRide.kinds.length];

/** ?mode=relax&ride=moto: in the saddle from the start, without ?debug */
export function askedKind(search: string): RideKind | null {
	const kind = new URLSearchParams(search).get('ride');

	return isKind(kind) ? kind : null;
}

/** Along a road one looks for room every so many metres, and it does not come down on the player's feet */
const Every = 4;
const Clear = 2.5;
/** One behind the back is taken for so much farther away: what was called is to be seen coming, metres */
const Behind = 20;
/** Left between the wheels and the edge of the carriageway, metres */
const Kerb = 0.3;

/**
 * The nearest place on a road where a vehicle stands at its right edge, along it, and `isFree`. Null: no road near enough
 * @param facing heading one looks along, and would rather go
 */
export function findRoadside(
	lanes: readonly Lane[], x: number, z: number, scale: number, facing: number, width: number, isFree: (place: Placed) => boolean
): Placed | null {
	const places: (Placed & {away: number})[] = [];

	for (const {road: {points, half, isBridge, oneway}} of lanes) {
		// what is put on a road begins on the ground
		if (isBridge) {
			continue;
		}

		const aside = Math.max(0, half - (width / 2 + Kerb) * scale);

		for (let i = 1; i < points.length; i++) {
			const [ax, az] = points[i - 1];
			const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
			const long = Math.hypot(dx, dz);

			if (long === 0) {
				continue;
			}

			const along = Math.atan2(dx, dz);
			const isBack = !oneway && Math.cos(along - facing) < 0;
			const heading = isBack ? Math.atan2(-dx, -dz) : along;
			// the nearest point of this piece first, then on from there both ways
			const nearest = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (long * long)));
			const step = Every * scale / long;

			for (let n = -Math.floor(nearest / step); nearest + n * step <= 1; n++) {
				const t = nearest + n * step;
				// with x east and z south, the right of somebody heading h is (-cos h, sin h)
				const place = {x: ax + dx * t - Math.cos(heading) * aside, z: az + dz * t + Math.sin(heading) * aside, heading};
				const away = Math.hypot(place.x - x, place.z - z) / scale;

				if (away <= OwnRide.reach && away >= Clear) {
					const isBehind = (place.x - x) * Math.sin(facing) + (place.z - z) * Math.cos(facing) < -scale;

					places.push({...place, away: away + (isBehind ? Behind : 0)});
				}
			}
		}
	}

	places.sort((a, b) => a.away - b.away);

	const found = places.find(isFree);

	return found ? {x: found.x, z: found.z, heading: found.heading} : null;
}

/** Metres from the point to the edge of the nearest road, 0 on one. Infinity without any */
export function getOffRoad(lanes: readonly Lane[], x: number, z: number, scale: number): number {
	let least = Infinity;

	for (const {road: {points, half}} of lanes) {
		for (let i = 1; i < points.length; i++) {
			const [ax, az] = points[i - 1];
			const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
			const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

			least = Math.min(least, Math.hypot(ax + dx * t - x, az + dz * t - z) - half);
		}
	}

	return Math.max(0, least / scale);
}

/** What of the land is asked for a vehicle that slides on its side. Map units; null: not loaded */
export interface SlideLand {
	scale: number;
	/** How deep the vehicle would be in walls, trunks and other vehicles */
	depth(x: number, z: number): number;
	height(x: number, z: number): number | null;
	isWater(x: number, z: number): boolean;
	/** Metres beside the road */
	offRoad(x: number, z: number): number;
}

/**
 * Where it may slide to, for partmoor's `stepFallen`. What is already so where it fell (pressed against the rail, out in a field)
 * only must not get worse
 */
export function createSlideRule(land: SlideLand, x: number, z: number): (x: number, z: number) => boolean {
	const touch = land.depth(x, z) + 0.02 * land.scale;
	const off = Math.max(OwnRide.slideOff, land.offRoad(x, z));
	let last = {x, z, height: land.height(x, z)};

	return (toX, toZ) => {
		const height = land.height(toX, toZ);

		if (height === null || land.isWater(toX, toZ) || land.depth(toX, toZ) > touch || land.offRoad(toX, toZ) > off) {
			return false;
		}

		const gone = Math.hypot(toX - last.x, toZ - last.z);

		// over half a metre: closer together a small step in the ground would look like a cliff
		if (gone >= 0.5 * land.scale) {
			if (last.height !== null && Math.abs(height - last.height) / gone > OwnRide.slideSteep) {
				return false;
			}

			last = {x: toX, z: toZ, height};
		}

		return true;
	};
}

export interface Pointer {
	/** Whole metres */
	away: number;
	/** Radians from where one looks, clockwise: 0 ahead, a quarter turn to the right */
	turn: number;
}

/** Where the vehicle is, for who looks along `yaw` (0 towards +x, a quarter turn towards +z); null near it, and when it is too far off to walk to */
export function pointTo(me: {x: number; z: number; yaw: number}, to: {x: number; z: number}, scale: number): Pointer | null {
	const [dx, dz] = [to.x - me.x, to.z - me.z];
	const away = Math.hypot(dx, dz) / scale;

	if (away < OwnRide.findFrom || away > OwnRide.findTo) {
		return null;
	}

	const turn = Math.atan2(dz, dx) - me.yaw;

	return {away: Math.round(away), turn: Math.atan2(Math.sin(turn), Math.cos(turn))};
}

export const describeAway = (metres: number): string => metres < 1000 ? `${metres} 公尺` : `${(metres / 1000).toFixed(1)} 公里`;

/** A vehicle as it is kept. `body` and `paint` are those of a car from the street: `color` alone names one of the family's */
export interface KeptRide {
	kind: RideKind;
	color: number;
	body?: number;
	paint?: number;
	x: number;
	z: number;
	heading: number;
}

export function keepRide({type, kind, paint, rider}: Vehicle, {x, z, heading}: Placed): KeptRide {
	return {
		kind: type, color: type === 'car' ? rider : kind, ...(type === 'car' ? {body: kind, paint} : {}), x, z, heading
	};
}

/** The vehicle as it was. Games kept before #1401 have no body: those cars are the family's */
export function createKept({kind, color, body, paint}: Pick<KeptRide, 'kind' | 'color' | 'body' | 'paint'>): Vehicle {
	if (kind === 'moto') {
		return createMoto(color);
	}

	if (kind === 'scooter') {
		return createScooter(color);
	}

	const car = createOwnCar(color);
	const known = CarKinds[body];

	return known ? {...car, kind: body, paint: paint % known.paints.length, length: known.length} : car;
}

/** Half the width of the map, map units */
const WorldReach = 20037509;
const isOnMap = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= WorldReach;
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

export function readRide(value: any): KeptRide | null {
	return isKind(value?.kind) && typeof value.color === 'number' && value.color >= 0 && Number.isFinite(value.color) &&
		isOnMap(value.x) && isOnMap(value.z) && Number.isFinite(value.heading) ? {
			kind: value.kind, color: value.color, ...(isCount(value.body) && isCount(value.paint) ? {body: value.body, paint: value.paint} : {}),
			x: value.x, z: value.z, heading: value.heading
		} : null;
}

/** Where the ways of playing without a save of their own keep it. The survival game has it in its save (save.ts) */
export const getRideKey = (mode: GameMode): string => `tiecuo-ride-${mode}`;

export function parseRide(text: string | null): KeptRide | null {
	try {
		return readRide(JSON.parse(text));
	} catch (e) {
		return null;
	}
}
