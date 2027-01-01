import MathUtils from "~/lib/math/MathUtils";
import * as config from "~/resources/config.json";
import {Alignment, Corridor, CuttingRules, isInCorridor} from "~/lib/scenery/trainGround";

// The scenery train (#1163), 關渡 to 淡水: its numbers and what needs no map and no picture. The shapes are made by
// tools/train/convert.py (src/resources/train/), the driving is partmoor's `rail`. All numbers are in `train` of
// src/resources/config.json; here meters are real ones, north and east of the line's origin

export interface TrainSettings {
	on: boolean;
	/** Where `?train` begins: the platform of 關渡 */
	start: {lat: number; lon: number; yaw: number};
	/** m/s, m/s² */
	maxSpeed: number; acceleration: number; braking: number; drag: number;
	/** The cars: how many, the model of the library that stands in for them (the real ones are stage 3), and of one car in meters */
	cars: number; car: string; length: number; width: number; spacing: number; wheelbase: number; coupling: number;
	/** Meters the rail of the path lies over the land */
	lift: number;
	/** Meters past each mouth of a tunnel that the track stays straight between the two */
	portal: number;
	corridor: Corridor;
	/** Before the mouths of the tunnels, where the land lies over the rail */
	cutting: CuttingRules;
	/** Meters beside the corridor within which rail of the map is taken for this line, and not drawn */
	rail: number;
	/** The stations: the map's own buildings with their middle within `clear` meters of one of these lines give way */
	clear: number;
	sites: number[][];
}

export const TrainConfig = (config as unknown as {train: TrainSettings}).train;

/** `?train` in the address turns it on, or `train.on` */
export const wantsTrain = (search: string, settings: TrainSettings = TrainConfig): boolean =>
	settings.on || new URLSearchParams(search).has('train');

/** Is (x, z), Mercator meters north and east, on the ground of a station of the line */
export function isOnStation(x: number, z: number, settings: TrainSettings = TrainConfig): boolean {
	const {lat, lon} = MathUtils.meters2degrees(x, z);
	// meters north and east of a degree, near enough over a station
	const north = 111320;
	const east = north * Math.cos(lat * Math.PI / 180);

	return settings.sites.some(([fromLat, fromLon, toLat, toLon]) => {
		const [ax, az] = [(fromLat - lat) * north, (fromLon - lon) * east];
		const [dx, dz] = [(toLat - fromLat) * north, (toLon - fromLon) * east];
		const share = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz)));

		return Math.hypot(ax + dx * share, az + dz * share) < settings.clear;
	});
}

/** cos 30°: what crosses the line at more is another railway */
const Along = 0.866;

/**
 * Is a piece of the map's railway, from and to in Mercator meters north and east, this line: beside its path and running
 * with it (#1163)
 */
export function getLineRail(
	line: Pick<LineData, 'origin' | 'path'>, settings: TrainSettings = TrainConfig
): (ax: number, az: number, bx: number, bz: number) => boolean {
	const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
	const scale = MathUtils.getMercatorScaleFactor(line.origin.lat);
	const path = new Alignment(line.path, Math.max(...settings.corridor) + settings.rail);

	return (ax, az, bx, bz): boolean => {
		const beside = path.find(((ax + bx) / 2 - origin.x) / scale, ((az + bz) / 2 - origin.y) / scale);
		const length = Math.hypot(bx - ax, bz - az) || 1;

		return !!beside && isInCorridor(beside, settings.corridor, settings.rail) &&
			Math.abs((bx - ax) * beside.north + (bz - az) * beside.east) / length > Along;
	};
}

/** src/resources/train/line.json */
export interface LineData {
	source: {repo: string; commit: string; licence: string; map: string};
	origin: {lat: number; lon: number};
	from: number; to: number; trackLength: number; vertices: number;
	objects: Record<string, number>;
	stations: {name: string; distance: number}[];
	tunnels: number[][];
	/** Of each tunnel, where its roof begins and ends; `tunnels` has the walls of the approaches too */
	mouths: number[][];
	/** d, north, east, meters above the flat land of the reference */
	path: number[][];
	platforms: {d: number; y: number; corners: number[][]}[];
	materials: {key: string; texture: string | null; color: string; tile?: number; opacity?: number}[];
	chunks: {x: number; z: number; from: number; groups: number[][]; lines: number[] | null}[];
}

/** Meters between two looks at the land under the line */
export const ProfileStep = 20;
/** Meters at each side of a station that are level, and over which the slope then comes back */
const Level = 120;
const Blend = 100;

export interface Profile {
	/** Meters of height of the rail at d meters along the line, without what the reference raises it by */
	at(d: number): number;
}

/**
 * The height of the track from the land under it. `land` has one value every ProfileStep from `line.from`, null where the
 * map has not come: the neighbours stand in. Under a hill it goes straight from mouth to mouth, bumps are filled, the
 * stations are level
 */
export function buildProfile(line: LineData, land: (number | null)[], lift: number, portal: number): Profile {
	const count = land.length;
	const d = (i: number): number => line.from + i * ProfileStep;
	const isHidden = (i: number): boolean => line.tunnels.some(([a, b]) => d(i) > a - portal && d(i) < b + portal);
	const known: (number | null)[] = land.map((h, i) => isHidden(i) ? null : h);
	const filled = known.map((h, i) => {
		if (h !== null) {
			return h;
		}

		let a = i - 1;
		let b = i + 1;

		while (a >= 0 && known[a] === null) a--;
		while (b < count && known[b] === null) b++;

		if (a < 0) return b < count ? known[b] : 0;
		if (b >= count) return known[a];

		return known[a] + (known[b] - known[a]) * (i - a) / (b - a);
	});
	const window = (values: number[], half: number, of: (part: number[]) => number): number[] =>
		values.map((_, i) => of(values.slice(Math.max(0, i - half), i + half + 1)));
	const smooth = window(window(filled, 2, part => Math.max(...part)), 3, part => part.reduce((a, b) => a + b, 0) / part.length);
	const sample = (values: number[], at: number): number => {
		const i = Math.max(0, Math.min(count - 1, (at - line.from) / ProfileStep));
		const low = Math.floor(i);
		const high = Math.min(count - 1, low + 1);

		return values[low] + (values[high] - values[low]) * (i - low);
	};
	const level = line.stations.map(s => ({d: s.distance, height: sample(smooth, s.distance)}));
	const final = smooth.map((h, i) => {
		for (const station of level) {
			const away = Math.abs(d(i) - station.d);

			if (away < Level + Blend) {
				const share = Math.min(1, (Level + Blend - away) / Blend);

				return h + (station.height - h) * share;
			}
		}

		return h;
	});

	return {at: (at: number): number => sample(final, at) + lift};
}

export function isInside(x: number, z: number, corners: number[][]): boolean {
	let inside = false;

	for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
		const [ax, az] = corners[i];
		const [bx, bz] = corners[j];

		if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) {
			inside = !inside;
		}
	}

	return inside;
}

/** What the driving keys and pedals mean to a train: the other way than it rolls brakes first */
export function getTrainInput(throttle: number, handbrake: boolean, speed: number): {go: boolean; brake: boolean; reverse: boolean} {
	const against = throttle > 0 && speed < -0.1 || throttle < 0 && speed > 0.1;

	return {go: throttle > 0 && !against && !handbrake, brake: handbrake || against, reverse: throttle < 0 && !against && !handbrake};
}

/** The station within `reach` meters of d, or null */
export function getStation(line: LineData, d: number, reach: number = Level): {name: string; distance: number} | null {
	return line.stations.find(s => Math.abs(s.distance - d) < reach) ?? null;
}
