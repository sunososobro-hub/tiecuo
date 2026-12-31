import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";

// Where the carriageways are, for everything that stands on the ground (#267): how far a spot is from them, and where
// beside them a thing that fell on one goes. Plain numbers, any unit; the callers use metres

export type Point = [number, number];

export interface Carriageway {
	points: Point[];
	halfWidth: number;
}

/** Farther than this from a road's edge it counts as nowhere near one */
const Reach = 6;
/** How far a thing is pushed before it is rather left out */
export const MaxPush = 12;
const RingStep = 0.5;
const RingDirections = 16;
/** A pushed thing stands this far off walls and water */
const WallGap = 0.2;

interface Segment {
	a: Point;
	b: Point;
	/** Half the width of the road; 0 for the outline of a road area */
	half: number;
}

function project([x, z]: Point, a: Point, b: Point): Point {
	const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
	const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));

	return [a[0] + dx * t, a[1] + dz * t];
}

function isInside(x: number, z: number, polygon: Point[]): boolean {
	let inside = false;

	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [[xi, zi], [xj, zj]] = [polygon[i], polygon[j]];

		if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) {
			inside = !inside;
		}
	}

	return inside;
}

export default class RoadSpace {
	private readonly segments = new Grid<Segment>();
	private readonly areas = new Grid<Point[]>();
	private readonly walls = new Grid<Point[]>();

	/** `areas` are closed outlines of road surface (junctions), `walls` of what nothing is pushed into */
	public constructor(roads: Carriageway[], areas: Point[][] = [], walls: Point[][] = []) {
		for (const {points, halfWidth} of roads) {
			points.slice(1).forEach((b, i) =>
				this.segments.addAround({a: points[i], b, half: halfWidth}, [points[i], b], halfWidth + Reach));
		}

		for (const polygon of areas) {
			this.areas.addAround(polygon, polygon, Reach);
			polygon.slice(1).forEach((b, i) => this.segments.addAround({a: polygon[i], b, half: 0}, [polygon[i], b], Reach));
		}

		walls.forEach(polygon => this.walls.addAround(polygon, polygon, WallGap));
	}

	/** Distance to the nearest edge of a road, below zero on one. Anything beyond a few metres may read as Infinity */
	public gap(x: number, z: number): number {
		let gap = Infinity;
		let isOnArea = false;

		for (const polygon of this.areas.find(x, z, x, z)) {
			isOnArea = isOnArea || isInside(x, z, polygon);
		}

		for (const {a, b, half} of this.segments.find(x, z, x, z)) {
			const [px, pz] = project([x, z], a, b);

			gap = Math.min(gap, Math.hypot(px - x, pz - z) - half);
		}

		return isOnArea ? Math.min(gap, -0.01) : gap;
	}

	private isInWall(x: number, z: number): boolean {
		return Array.from(this.walls.find(x, z, x, z)).some(polygon => isInside(x, z, polygon) || polygon.some((b, i) => {
			if (i === 0) {
				return false;
			}

			const [px, pz] = project([x, z], polygon[i - 1], b);

			return Math.hypot(px - x, pz - z) < WallGap;
		}));
	}

	/**
	 * Where a thing of `radius` meant for (x, z) stands: there, if it keeps off the roads; else the nearest open spot
	 * beside them; else nowhere (null)
	 */
	public place(x: number, z: number, radius: number): Point | null {
		if (this.gap(x, z) >= radius) {
			return [x, z];
		}

		const fits = ([px, pz]: Point): boolean => this.gap(px, pz) >= radius && !this.isInWall(px, pz);
		const beside: Point[] = [];

		// Straight across from every road nearby, on both sides
		for (const {a, b, half} of this.segments.find(x - MaxPush, z - MaxPush, x + MaxPush, z + MaxPush)) {
			const [px, pz] = project([x, z], a, b);
			const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

			if (length === 0) {
				continue;
			}

			const [nx, nz] = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
			const out = half + radius + 0.01;

			beside.push([px + nx * out, pz + nz * out], [px - nx * out, pz - nz * out]);
		}

		const distance = ([px, pz]: Point): number => Math.hypot(px - x, pz - z);
		const straight = beside.filter(p => distance(p) <= MaxPush).sort((a, b) => distance(a) - distance(b)).find(fits);

		// Corners of junctions and walls in the way: look all around, nearest first
		for (let r = RingStep; r <= MaxPush && !(straight && distance(straight) <= r); r += RingStep) {
			for (let i = 0; i < RingDirections; i++) {
				const angle = i / RingDirections * Math.PI * 2;
				const point: Point = [x + Math.cos(angle) * r, z + Math.sin(angle) * r];

				if (fits(point)) {
					return point;
				}
			}
		}

		return straight ?? null;
	}

	/** The point on the middle of the nearest road, for things that face the road. Null when there is none nearby */
	public nearest(x: number, z: number): Point | null {
		let best: Point = null;
		let bestGap = Infinity;

		for (const {a, b, half} of this.segments.find(x - MaxPush, z - MaxPush, x + MaxPush, z + MaxPush)) {
			const p = project([x, z], a, b);
			const gap = Math.hypot(p[0] - x, p[1] - z) - half;

			if (gap < bestGap) {
				[best, bestGap] = [p, gap];
			}
		}

		return best;
	}
}
