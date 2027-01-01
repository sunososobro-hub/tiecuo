// A stretch of street as one line, over the ends of the roads it is made of (#1148, W6): what drives by, where the roadblock is and
// where a car is taken all go by it. Pure numbers: no drawing.
// 自己寫 接路：partmoor 沒有「把幾條路接成一段直的」的零件，地圖給的路一段一段，短的只有幾十公尺
import type {Placed, RoadLine} from "../traffic";

type Point = [number, number];

export interface StreetPath {
	points: Point[];
	/** Metres from the first point to each of them */
	runs: number[];
	/** Half the width of the road between each point and the next, metres */
	halves: number[];
	/** Metres */
	length: number;
	/** Metres along it to the place it was asked for */
	at: number;
	/** From there to the middle of the road, metres */
	away: number;
	scale: number;
}

/** Two ends nearer than this are one junction, metres */
const Joint = 2;
/** A road goes on in the straightest one there is, round a corner when it has to, but never back: about 105 degrees */
const Straight = -0.25;
const MostRoads = 12;
/** 估：half as wide as this is an alley nobody has to drive through, metres */
export const NarrowHalf = 1.9;

const size = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The nearest place on a line of points, map units */
function project(points: Point[], x: number, z: number): {away: number; run: number} {
	let best = {away: Infinity, run: 0};
	let run = 0;

	for (let i = 1; i < points.length; i++) {
		const [ax, az] = points[i - 1];
		const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
		const long = Math.hypot(dx, dz);
		const t = long > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / long ** 2)) : 0;
		const away = Math.hypot(ax + dx * t - x, az + dz * t - z);

		if (away < best.away) {
			best = {away, run: run + long * t};
		}

		run += long;
	}

	return best;
}

/** Where a road goes on from `end`, the way `dx`, `dz` leads: the straightest of them, or null */
function goOn(roads: readonly RoadLine[], used: Set<RoadLine>, end: Point, [dx, dz]: Point, scale: number): {road: RoadLine; points: Point[]} | null {
	let best: {road: RoadLine; points: Point[]; turn: number} = null;

	for (const road of roads) {
		if (used.has(road)) {
			continue;
		}

		const k = road.points.findIndex(point => size(point, end) < Joint * scale);

		if (k === -1) {
			continue;
		}

		for (const points of [road.points.slice(k + 1), road.points.slice(0, k).reverse()]) {
			const first = points.find(point => size(point, end) > Joint * scale);

			if (!first) {
				continue;
			}

			const turn = ((first[0] - end[0]) * dx + (first[1] - end[1]) * dz) / (size(first, end) * Math.hypot(dx, dz));

			if (turn > Straight && (!best || turn > best.turn)) {
				best = {road, points, turn};
			}
		}
	}

	return best;
}

/**
 * The streets around a place, the nearest first, each as far as `reach` metres to both sides or to where it ends. The same ones for the same roads
 * @param within so near the road has to be, metres
 * @param most no more than so many
 */
export function findStreets(
	roads: readonly RoadLine[], x: number, z: number, scale: number, within: number, reach: number, narrowest: number = NarrowHalf, most: number = 4
): StreetPath[] {
	const wide = roads.filter(({half, isBridge, points}) => !isBridge && points.length > 1 && half / scale >= narrowest);
	const near = wide.map(road => ({road, ...project(road.points, x, z)}))
		.filter(({away}) => away <= within * scale)
		.sort((a, b) => a.away - b.away || a.road.points[0][0] - b.road.points[0][0]);
	const taken = new Set<RoadLine>();
	const streets: StreetPath[] = [];

	for (const {road} of near) {
		if (streets.length < most && !taken.has(road)) {
			const {used, street} = follow(wide, road, x, z, scale, reach);

			used.forEach(one => taken.add(one));
			streets.push(street);
		}
	}

	return streets;
}

/** The nearest of them, or null */
export const findStreet = (roads: readonly RoadLine[], x: number, z: number, scale: number, within: number, reach: number, narrowest: number = NarrowHalf): StreetPath | null => (
	findStreets(roads, x, z, scale, within, reach, narrowest, 1)[0] ?? null
);

/** From one road on, over its ends */
function follow(wide: readonly RoadLine[], road: RoadLine, x: number, z: number, scale: number, reach: number): {used: Set<RoadLine>; street: StreetPath} {
	const used = new Set([road]);
	let points = road.points.slice();
	let halves = points.slice(1).map(() => road.half / scale);

	for (const isBack of [false, true]) {
		if (isBack) {
			points.reverse();
			halves.reverse();
		}

		for (let i = 0; i < MostRoads; i++) {
			const total = points.reduce((sum, point, k) => k ? sum + size(point, points[k - 1]) : 0, 0);

			if (total - project(points, x, z).run >= reach * scale) {
				break;
			}

			const end = points[points.length - 1];
			const before = points.slice().reverse().find(point => size(point, end) > Joint * scale);
			const next = before && goOn(wide, used, end, [end[0] - before[0], end[1] - before[1]], scale);

			if (!next) {
				break;
			}

			used.add(next.road);
			points = [...points, ...next.points];
			halves = [...halves, ...next.points.map(() => next.road.half / scale)];
		}
	}

	// back to the way the first road runs
	points.reverse();
	halves.reverse();

	const runs = points.reduce((list: number[], point, i) => [...list, i ? list[i - 1] + size(point, points[i - 1]) / scale : 0], []);
	const {run, away} = project(points, x, z);

	return {used, street: {points, runs, halves, length: runs[runs.length - 1], at: run / scale, away: away / scale, scale}};
}

/** Half the width of the road at `s` metres along, metres */
export function getHalf({runs, halves}: StreetPath, s: number): number {
	const i = runs.findIndex(run => run > s);

	return halves[i === -1 ? halves.length - 1 : Math.max(0, i - 1)];
}

/** `s` metres along and `aside` metres to the right of who goes forward, looking that way */
export function placeOn({points, runs, scale}: StreetPath, s: number, aside: number = 0): Placed {
	let i = runs.findIndex(run => run > s);
	i = i === -1 ? points.length - 1 : Math.max(1, i);

	// two points in one place give no way to look
	while (i > 1 && runs[i] - runs[i - 1] < 1e-6) {
		i--;
	}

	const [ax, az] = points[i - 1];
	const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
	const t = (s - runs[i - 1]) / (runs[i] - runs[i - 1] || 1);
	const heading = Math.atan2(dx, dz);

	// with x east and z south, the right of somebody heading h is (-cos h, sin h)
	return {x: ax + dx * t - Math.cos(heading) * aside * scale, z: az + dz * t + Math.sin(heading) * aside * scale, heading};
}

/** Something `length` metres long with both ends on the road, so that it turns through a bend. `isForward`: with the line or against it */
export function placeLong(path: StreetPath, s: number, length: number, asideAt: (s: number) => number, isForward: boolean): Placed {
	const clamp = (value: number): number => Math.max(0, Math.min(path.length, value));
	const [low, high] = [clamp(s - length * 0.32), clamp(s + length * 0.32)];
	const [a, b] = [placeOn(path, low, asideAt(low)), placeOn(path, high, asideAt(high))];
	const sign = isForward ? 1 : -1;
	const [dx, dz] = [(b.x - a.x) * sign, (b.z - a.z) * sign];

	return {x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, heading: Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : a.heading + (isForward ? 0 : Math.PI)};
}
