/**
 * The middle of a road that OpenStreetMap draws as two one-way lines, opposite ways (issue #197). The strip left between
 * the two is asphalt with a divider on it; it stops short of every road that crosses or joins. A single two-way line
 * gets none, its centre line is painted by the road itself. All sizes are in meters; points are [north, east].
 */

type Point = [number, number];

export interface DividerRoad {
	points: Point[];
	halfWidth: number;
	roadClass: string | null;
	/** 1: traffic runs only along the points, -1: only against them */
	oneway?: number;
}

export interface Strip {
	line: Point[];
	width: number;
}

const DividedClasses = new Set(['primary', 'secondary', 'tertiary']);
/** Gap between the edges of the two carriageways for which they are taken to be one road */
const MinGap = 0.4;
const MaxGap = 8;
/** A wider gap is road that the number of lanes did not tell of: the divider stays this wide */
const MaxIsland = 3;
const Step = 1;
/** Kept clear beyond the edge of a road that crosses or joins: crosswalk and turning room */
const JunctionGap = 6;
const MinLength = 12;
/** Taiwan 101 and the streets around it: the first area (issue #197) */
export const DividerArea = {minLat: 25.0285, maxLat: 25.0405, minLon: 121.5575, maxLon: 121.5700};

interface Segment {
	a: Point;
	/** Unit direction, the way the traffic runs if one way */
	u: Point;
	length: number;
	road: DividerRoad;
}

function getSegments(road: DividerRoad): Segment[] {
	const points = road.oneway === -1 ? road.points.slice().reverse() : road.points;

	return points.slice(1).map((b, i) => {
		const a = points[i];
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

		return {a, u: <Point>[(b[0] - a[0]) / length, (b[1] - a[1]) / length], length, road};
	}).filter(segment => segment.length > 0);
}

function getDistance([x, z]: Point, {a, u, length}: Segment): number {
	const t = Math.min(length, Math.max(0, (x - a[0]) * u[0] + (z - a[1]) * u[1]));

	return Math.hypot(a[0] + u[0] * t - x, a[1] + u[1] * t - z);
}

/** The middle and the gap beside `point` of a carriageway running `u`, or null */
function getMiddle(point: Point, {u, road}: Segment, others: Segment[], all: Segment[]): {middle: Point; gap: number} {
	// The other carriageway is on the driver's left
	const left: Point = [u[1], -u[0]];
	let best: {distance: number; gap: number; road: DividerRoad} = null;

	for (const other of others) {
		if (other.road === road || u[0] * other.u[0] + u[1] * other.u[1] > -0.97) {
			continue;
		}

		const t = (point[0] - other.a[0]) * other.u[0] + (point[1] - other.a[1]) * other.u[1];

		if (t < 0 || t > other.length) {
			continue;
		}

		const distance = (other.a[0] + other.u[0] * t - point[0]) * left[0] + (other.a[1] + other.u[1] * t - point[1]) * left[1];

		if (distance > 0 && (!best || distance < best.distance)) {
			best = {distance, gap: distance - road.halfWidth - other.road.halfWidth, road: other.road};
		}
	}

	if (!best || best.gap < MinGap || best.gap > MaxGap) {
		return null;
	}

	const offset = road.halfWidth + best.gap / 2;
	const middle: Point = [point[0] + left[0] * offset, point[1] + left[1] * offset];

	for (const other of all) {
		if (other.road === road || other.road === best.road) {
			continue;
		}

		const isAlong = Math.abs(u[0] * other.u[0] + u[1] * other.u[1]) > 0.9;
		const reach = other.road.halfWidth + (isAlong ? best.gap / 2 : JunctionGap);

		if (getDistance(middle, other) < reach) {
			return null;
		}
	}

	return {middle, gap: best.gap};
}

/** Strips between paired carriageways inside a tile of side `size`, and the dividers on them */
export default function getDividers(roads: DividerRoad[], size: number, isWanted: (x: number, z: number) => boolean): {
	fills: Strip[];
	islands: Strip[];
} {
	const all = roads.filter(road => road.roadClass !== null).flatMap(getSegments);
	const divided = all.filter(({road}) => DividedClasses.has(road.roadClass) && !!road.oneway);
	const fills: Strip[] = [];
	const islands: Strip[] = [];

	for (const road of new Set(divided.map(segment => segment.road))) {
		let line: Point[] = [];
		let gaps: number[] = [];

		const finish = (): void => {
			if ((line.length - 1) * Step >= MinLength) {
				const gap = gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
				const thinned = line.filter((_, i) => i % 4 === 0 || i === line.length - 1);

				// Both sides overlap a little, so no ground shows along the edges
				fills.push({line: thinned, width: gap + 0.6});
				islands.push({line: thinned, width: Math.min(gap, MaxIsland)});
			}

			line = [];
			gaps = [];
		};

		for (const segment of divided.filter(segment => segment.road === road)) {
			const {a, u, length} = segment;

			for (let s = 0; s < length; s += Step) {
				const found = getMiddle([a[0] + u[0] * s, a[1] + u[1] * s], segment, divided, all);

				// Each pair is drawn once, from the carriageway heading north (or due east), and only in its own tile
				const isMine = u[0] > 1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] > 0);

				if (!isMine || !found || found.middle.some(v => v < 0 || v > size) || !isWanted(...found.middle)) {
					finish();
					continue;
				}

				const last = line[line.length - 1];

				// The gap changed suddenly (a turning lane starts): a new strip
				if (last && (Math.hypot(found.middle[0] - last[0], found.middle[1] - last[1]) > Step * 2.5 ||
					Math.abs(found.gap - gaps[0]) > 1.5)) {
					finish();
				}

				line.push(found.middle);
				gaps.push(found.gap);
			}
		}

		finish();
	}

	return {fills, islands};
}
