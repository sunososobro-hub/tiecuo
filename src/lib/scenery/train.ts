import MathUtils from "~/lib/math/MathUtils";
import * as config from "~/resources/config.json";
import {Alignment, Corridor, CuttingRules, isInCorridor} from "~/lib/scenery/trainGround";
import type {Fitting, GateSettings, Lay} from "~/lib/scenery/trainStations";

// The scenery train (#1163), 北投 to 淡水: its numbers and what needs no map and no picture. The shapes are made by
// tools/train/convert.py (src/resources/train/), the driving is partmoor's `rail`. All numbers are in `train` of
// src/resources/config.json; here meters are real ones, north and east of the line's origin

export interface TrainSettings {
	on: boolean;
	/** The platforms one may begin on, by the code of `?train=<code>`; `home` is the one of a bare `?train` */
	home: string;
	starts: Record<string, TrainStart>;
	/** One drives it oneself; otherwise one sits in it and it goes by itself (#1283). `?drive` in the address does the same */
	drive: boolean;
	/** Seconds it stands at every station */
	dwell: number;
	/** The eyes at the window: meters left of the middle of the car, ahead of it and over the rail; `turn`: degrees to the left one looks at first */
	seat: {left: number; forward: number; up: number; turn: number};
	/** The other view, ahead of the nose */
	front: {ahead: number; up: number};
	/** m/s, m/s² */
	maxSpeed: number; acceleration: number; braking: number; drag: number;
	/** The cars: how many, the model of the library that stands in for them (the real ones are stage 3), and of one car in meters */
	cars: number; car: string; length: number; width: number; spacing: number; wheelbase: number; coupling: number;
	/** Meters the rail of the path lies over the land */
	lift: number;
	/** Meters past each mouth of a tunnel that the track stays straight between the two */
	portal: number;
	corridor: Corridor;
	/** Meters left and right of the path that the bodies of the trains of both tracks take: no house may stand in it */
	body: Corridor;
	/** Before the mouths of the tunnels, where the land lies over the rail */
	cutting: CuttingRules;
	/** The dark inside a mouth: meters left and right of the path, up from its rail, and in from the mouth */
	shade: {left: number; right: number; height: number; inset: number};
	/** Meters beside the corridor within which rail of the map is taken for this line, and not drawn */
	rail: number;
	/** The gates on the edge of a platform (#1328) */
	gates: GateSettings;
	/** The stations: the map's own buildings with their middle within `clear` meters of one of these lines give way */
	clear: number;
	sites: number[][];
	/**
	 * Bridges of the map across the line: `headroom` meters over the rail to their underside, those with their top more
	 * than `below` meters under it pass below the track. Raised with ramps no steeper than `steepest` (`steepestFoot`)
	 */
	over: {headroom: number; below: number; steepest: number; steepestFoot: number};
	/**
	 * Of a tunnel the line begins in: meters its roof stands over the rail, and the dark deep inside it, where the land
	 * covers the roof. Nearer the mouth the land inside is cut away. `inside`: meters behind the other mouths at most in
	 * which land lower than the cars is cut away too
	 */
	underground: {roof: number; inside: number; shade: TrainSettings['shade']};
}

export interface TrainStart {name: string; lat: number; lon: number; yaw: number}

export const TrainConfig = (config as unknown as {train: TrainSettings}).train;

/** `?train` in the address turns it on, or `train.on` */
export const wantsTrain = (search: string, settings: TrainSettings = TrainConfig): boolean =>
	settings.on || new URLSearchParams(search).has('train');

/** Does one drive it oneself: off unless asked for (#1283) */
export const wantsDriving = (search: string, settings: TrainSettings = TrainConfig): boolean =>
	settings.drive || new URLSearchParams(search).has('drive');

/** The station asked for with `?train=<code>`, or null: a bare `?train` and codes nobody has */
export function getAskedStart(search: string, settings: TrainSettings = TrainConfig): TrainStart | null {
	const code = new URLSearchParams(search).get('train');

	return code && Object.prototype.hasOwnProperty.call(settings.starts, code) ? settings.starts[code] : null;
}

/** Where `?train` begins */
export const getTrainStart = (search: string, settings: TrainSettings = TrainConfig): TrainStart =>
	getAskedStart(search, settings) ?? settings.starts[settings.home];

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

/** Meters inside a mouth from which the town over a tunnel is left as it is */
const Deep = 30;

/** Is d so far down the tunnel the line begins in that the street over it keeps its houses and its green */
export const isUnderStreet = ({from, mouths}: Pick<LineData, 'from' | 'mouths'>, d: number): boolean =>
	mouths.some(([a, b]) => a <= from && d < b - Deep);

/** Meters the rail of the path of line.json lies above the land it was made on, at d */
function getRise(path: number[][], d: number): number {
	let low = 0;
	let high = path.length - 1;

	while (high - low > 1) {
		const middle = (low + high) >> 1;

		if (path[middle][0] > d) high = middle;
		else low = middle;
	}

	const [a, b] = [path[low], path[high]];

	return a[3] + (b[3] - a[3]) * Math.max(0, Math.min(1, (d - a[0]) / (b[0] - a[0] || 1)));
}

/**
 * What of the town is in the way of this line (#1163), in Mercator meters north and east: `isBare`, where no plant may
 * stand, `isCrossed`, is the outline of a building within the body of a train on either track, and `isStrungAcross`,
 * does a wire hang across it
 */
export function getLineTown(
	line: Pick<LineData, 'origin' | 'path' | 'from' | 'mouths'>, settings: TrainSettings = TrainConfig
): {
	isBare: (x: number, z: number) => boolean;
	isCrossed: (ring: number[][]) => boolean;
	isStrungAcross: (ax: number, az: number, bx: number, bz: number) => boolean;
} {
	const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
	const scale = MathUtils.getMercatorScaleFactor(line.origin.lat);
	const path = new Alignment(line.path, Math.max(...settings.corridor, ...settings.body) + 1);
	const toLine = (x: number, z: number): [number, number] => [(x - origin.x) / scale, (z - origin.y) / scale];
	const isWithin = (x: number, z: number, corridor: Corridor, extra: number): boolean => {
		const beside = path.find(x, z);

		return !!beside && isInCorridor(beside, corridor, extra) && !isUnderStreet(line, beside.d);
	};

	return {
		// plants go by the roof of the tunnel and not by the street: where the land is lower than it, they would stand in its walls
		isBare: (x, z): boolean => {
			const beside = path.find(...toLine(x, z));

			return !!beside && isInCorridor(beside, settings.corridor, 1) &&
				!(isUnderStreet(line, beside.d) && getRise(line.path, beside.d) + settings.underground.roof <= 0);
		},
		isStrungAcross: (ax, az, bx, bz): boolean => {
			const [[fromX, fromZ], [toX, toZ]] = [toLine(ax, az), toLine(bx, bz)];
			const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toZ - fromZ)));

			return Array.from({length: steps + 1}, (_, k) => k / steps).some(share => {
				const beside = path.find(fromX + (toX - fromX) * share, fromZ + (toZ - fromZ) * share);

				// over a tunnel nobody on the train sees them
				return !!beside && isInCorridor(beside, settings.body, 1) &&
					!line.mouths.some(([a, b]) => beside.d >= a && beside.d <= b);
			});
		},
		isCrossed: (ring): boolean => {
			const corners = ring.map(([x, z]) => toLine(x, z));
			const [xs, zs] = [0, 1].map(k => corners.map(c => c[k]));
			const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
			// a wall within the body, every meter of it looked at
			const isWall = corners.some(([ax, az], i) => {
				const [bx, bz] = corners[(i + 1) % corners.length];
				const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));

				return Array.from({length: steps}, (_, k) => k / steps)
					.some(share => isWithin(ax + (bx - ax) * share, az + (bz - az) * share, settings.body, 0));
			});

			// or a house so wide that the track runs through it between its walls
			return isWall || line.path.some(([d, x, z]) =>
				x > x0 && x < x1 && z > z0 && z < z1 && !isUnderStreet(line, d) && isInside(x, z, corners));
		}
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
	/** `surface`: a set of pictures of its own (three/train/surfaces.ts) in the place of a `texture` of the map */
	materials: {key: string; texture?: string | null; surface?: string; color: string; tile?: number; opacity?: number; lay?: Lay}[];
	/** What stands at the stations (lib/scenery/trainStations.ts) */
	fittings: Fitting[];
	/** The shapes, one file for some hundreds of meters each (lib/scenery/trainSegments.ts) */
	segments: TrainSegment[];
}

/** What the rails of a track lie on */
export type TrackBed = 'slab' | 'sleepers';

/** Of a run of track: its first row, how many, meters from the beginning of its track, meters it lies lower than others */
export type TrackRun = [bed: TrackBed, first: number, count: number, at: number, low: number];

export interface TrainChunk {x: number; z: number; from: number; groups: number[][]; tracks: TrackRun[]}

export interface TrainSegment {
	file: string;
	/** Meters along the line this file has the shapes of */
	from: number; to: number;
	/** The meters its vertices count their place along the line from */
	base: number;
	vertices: number;
	/** `groups` and `tracks` count the vertices of this file */
	chunks: TrainChunk[];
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
