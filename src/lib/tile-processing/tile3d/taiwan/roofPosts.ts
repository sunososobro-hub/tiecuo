/**
 * Posts under a roof that OpenStreetMap draws with no walls (`building=roof`: canopies, shelters,
 * covered walks). Without them it hangs in the air (#949). Sizes in meters, points in tile units
 */

export type Point = [number, number];

export interface KeptClear {
	points: Point[];
	/** Meters from the middle of the road that stay free */
	halfWidth: number;
}

/** Higher than this it is the lid of a tower or of another part, not a canopy */
export const MaxPostHeight = 12;

/** Half the thickness of a post */
const HalfPost = 0.12;
/** From the corner towards the middle */
const Inset = 0.35;
/** No two posts closer than this */
const MinGap = 3;
/** A longer side gets posts in between */
const MaxSpan = 7;
const MaxPosts = 16;

function getDistance([x, z]: Point, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/**
 * Closed square outlines of the posts, wound like `ring` so that their walls face outwards.
 * Fewer than two would not hold a roof: then an empty list, and the roof is left out
 */
export function getRoofPosts(ring: Point[], roads: KeptClear[], scale: number): Point[][] {
	const first = ring[0], last = ring[ring.length - 1];
	const nodes = ring.length > 1 && first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;

	if (nodes.length < 3) {
		return [];
	}

	const centre: Point = [0, 1].map(k => nodes.reduce((sum, p) => sum + p[k], 0) / nodes.length) as Point;
	const corners: Point[] = [];
	const between: Point[] = [];
	let area = 0;

	nodes.forEach((a, i) => {
		const b = nodes[(i + 1) % nodes.length];
		const spans = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (MaxSpan * scale));

		area += a[0] * b[1] - b[0] * a[1];
		corners.push(a);

		for (let k = 1; k < spans; k++) {
			between.push([a[0] + (b[0] - a[0]) * k / spans, a[1] + (b[1] - a[1]) * k / spans]);
		}
	});

	const posts: Point[] = [];

	for (const [x, z] of corners.concat(between)) {
		const length = Math.hypot(centre[0] - x, centre[1] - z);
		const step = Math.min(Inset * scale, length / 2) / (length || 1);
		const at: Point = [x + (centre[0] - x) * step, z + (centre[1] - z) * step];
		const isOnRoad = roads.some(({points, halfWidth}) => points.some((p, i) =>
			i > 0 && getDistance(at, points[i - 1], p) < (halfWidth + HalfPost) * scale
		));

		if (posts.length < MaxPosts && !isOnRoad && posts.every(p => Math.hypot(p[0] - at[0], p[1] - at[1]) >= MinGap * scale)) {
			posts.push(at);
		}
	}

	if (posts.length < 2) {
		return [];
	}

	const half = HalfPost * scale;
	// Anticlockwise here; turned round where the roof's outline runs the other way
	const square: Point[] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];

	if (area < 0) {
		square.reverse();
	}

	return posts.map(([x, z]) => square.map(([sx, sz]) => <Point>[x + sx * half, z + sz * half]));
}
