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

interface Sample {
	middle: Point;
	gap: number;
	/** The way the traffic runs */
	u: Point;
	/** A road crosses here, or nearly: paved, but no divider */
	isCrossed: boolean;
}

const DividedClasses = new Set(['primary', 'secondary', 'tertiary']);
/** Gap between the edges of the two carriageways for which they are taken to be one road. Below the first of these it is only paved */
const MinIslandGap = 0.6;
const MinGap = -0.5;
const MaxGap = 10;
/** Of a wider gap some is road that the number of lanes did not tell of: this much on both sides together */
const FullIsland = 3;
const HiddenRoad = 2;
const Step = 1;
/** Kept clear beyond the edge of a road that crosses: crosswalk and turning room */
const JunctionGap = 7;
const MinLength = 12;
/** At a bend the two halves lose sight of each other: over this much the divider goes on */
const MaxBlind = 16;
/** Samples to each side over which the width of a divider is evened out */
const Smoothing = 5;
/** The asphalt between the halves comes in pieces of this many samples, which are quicker to look at one by one */
const FillPiece = 12;
/** On to the road on both sides, so no ground shows along the edges */
const FillOverlap = 0.3;
/** So far out of the tile the tile next door draws the same divider */
const Overhang = 45;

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

/** Does the other road come into the gap, near here? One that ends at the carriageway beside it leaves the divider whole */
function isCrossing([x, z]: Point, u: Point, halfGap: number, {a, u: v, length, road}: Segment): boolean {
	const along = (a[0] - x) * u[0] + (a[1] - z) * u[1];
	const aside = (a[0] - x) * -u[1] + (a[1] - z) * u[0];
	const slope = v[0] * -u[1] + v[1] * u[0];
	const [enter, leave] = [(-halfGap - aside) / slope, (halfGap - aside) / slope].sort((p, q) => p - q);
	const [from, to] = [Math.max(0, enter), Math.min(length, leave)];

	if (!(from < to)) {
		return false;
	}

	const run = v[0] * u[0] + v[1] * u[1];
	const places = [along + run * from, along + run * to];
	const reach = road.halfWidth / Math.abs(slope) + JunctionGap;

	return Math.min(...places) < reach && Math.max(...places) > -reach;
}

/** The middle and the gap beside `point` of a carriageway running `u`. Null without another half, 'taken' where a road runs between them */
function getMiddle(point: Point, {u, road}: Segment, others: Segment[], all: Segment[]): Sample | 'taken' | null {
	// The other carriageway is on the driver's left
	const left: Point = [u[1], -u[0]];
	let best: {distance: number; gap: number; road: DividerRoad} = null;

	for (const other of others) {
		if (other.road === road || u[0] * other.u[0] + u[1] * other.u[1] > -0.9) {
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

	let isCrossed = false;

	for (const other of all) {
		if (other.road === road || other.road === best.road) {
			continue;
		}

		const isAlong = Math.abs(u[0] * other.u[0] + u[1] * other.u[1]) > 0.9;

		if (isAlong && getDistance(middle, other) < other.road.halfWidth + best.gap / 2) {
			return 'taken';
		}

		isCrossed ||= !isAlong && isCrossing(middle, u, best.gap / 2, other);
	}

	return {middle, gap: best.gap, u, isCrossed};
}

/** An outline around samples, as wide as `getWidth` says; `cap` rounds off the ends */
function getOutline(samples: Sample[], widths: number[], cap: boolean): Point[] {
	const at = ({middle, u}: Sample, along: number, left: number): Point =>
		[middle[0] + u[0] * along + u[1] * left, middle[1] + u[1] * along - u[0] * left];
	const getCap = (sample: Sample, width: number, direction: number): Point[] => cap ? [-2, -1, 0, 1, 2].map(i => {
		const angle = i * Math.PI / 6;

		return at(sample, Math.cos(angle) * width / 2 * direction, -Math.sin(angle) * width / 2 * direction);
	}) : [];
	const last = samples.length - 1;

	return [
		...samples.map((sample, i) => at(sample, 0, widths[i] / 2)),
		...getCap(samples[last], widths[last], 1),
		...samples.map((sample, i) => at(sample, 0, -widths[i] / 2)).reverse(),
		...getCap(samples[0], widths[0], -1)
	];
}

/** Outlines of what lies between paired carriageways in and around a tile of side `size`, and of the dividers on it */
export default function getDividers(roads: DividerRoad[], size: number): {
	fills: Point[][];
	islands: Point[][];
} {
	const all = roads.filter(road => road.roadClass !== null).flatMap(getSegments);
	const divided = all.filter(({road}) => DividedClasses.has(road.roadClass) && !!road.oneway);
	const fills: Point[][] = [];
	const islands: Point[][] = [];
	const addIsland = (samples: Sample[], gaps: number[]): void => {
		if ((samples.length - 1) * Step >= MinLength) {
			const widths = gaps.map(gap => Math.min(gap, Math.max(FullIsland, gap - HiddenRoad)));
			const wanted = samples.map((_, i) => i).filter(i => i % 3 === 0 || i === samples.length - 1);

			islands.push(getOutline(wanted.map(i => samples[i]), wanted.map(i => widths[i]), true));
		}
	};

	for (const road of new Set(divided.map(segment => segment.road))) {
		let samples: Sample[] = [];
		let blind = 0;

		const finish = (): void => {
			if ((samples.length - 1) * Step >= MinLength) {
				const gaps = samples.map((_, i) => {
					const around = samples.slice(Math.max(0, i - Smoothing), i + Smoothing + 1);

					return around.reduce((sum, {gap}) => sum + gap, 0) / around.length;
				});

				for (let i = 0; i < samples.length - 1; i += FillPiece) {
					const piece = samples.slice(i, i + FillPiece + 1);

					fills.push(getOutline(piece, piece.map(({gap}) => gap + FillOverlap * 2), false));
				}

				let from = 0;

				for (let i = 0; i <= samples.length; i++) {
					if (i === samples.length || samples[i].isCrossed || gaps[i] < MinIslandGap) {
						addIsland(samples.slice(from, i), gaps.slice(from, i));
						from = i + 1;
					}
				}
			}

			samples = [];
			blind = 0;
		};

		for (const segment of divided.filter(segment => segment.road === road)) {
			const {a, u, length} = segment;

			// Each pair is drawn once, from the carriageway heading north (or due east)
			if (!(u[0] > 1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] > 0))) {
				finish();
				continue;
			}

			for (let s = 0; s < length; s += Step) {
				const found = getMiddle([a[0] + u[0] * s, a[1] + u[1] * s], segment, divided, all);

				if (found === null && samples.length > 0 && blind < MaxBlind) {
					blind += Step;
					continue;
				}

				if (found === null || found === 'taken' || found.middle.some(v => v < -Overhang || v > size + Overhang)) {
					finish();
					continue;
				}

				blind = 0;
				samples.push(found);
			}
		}

		finish();
	}

	return {fills, islands};
}
