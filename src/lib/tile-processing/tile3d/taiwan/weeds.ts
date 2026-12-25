import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import SeededRandom from "~/lib/math/SeededRandom";

// Clumps of weeds on the empty ground between town houses (#9). All sizes are in meters

const Step = 7;
const Jitter = 5;
/** Part of the empty spots that have a clump */
const Share = 0.45;
/** From the edge of a road, a wall or any mapped area: a clump is at most 2 m wide */
const Clearance = 1.2;
const ObjectClearance = 1.5;
/** The shrub cluster model is 7.4 m wide and 1.5 m high */
const Scale: [number, number] = [0.14, 0.3];

type Point = [number, number];

export interface Weed {
	x: number;
	z: number;
	rotation: number;
	scale: number;
}

function distance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

function isOnOrNear(x: number, z: number, polygon: Point[]): boolean {
	let inside = false;

	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [[xi, zi], [xj, zj]] = [polygon[i], polygon[j]];

		if (distance(x, z, polygon[j], polygon[i]) < Clearance) {
			return true;
		}

		if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) {
			inside = !inside;
		}
	}

	return inside;
}

/**
 * `wanted` says where weeds may be at all (in town), `roads` has every road and path,
 * `blocked` closed outlines of every mapped area, `taken` what already stands. `seed` differs from tile to tile
 */
export function getWeeds(
	wanted: (x: number, z: number) => boolean,
	roads: {points: Point[]; halfWidth: number}[],
	blocked: Point[][],
	taken: {x: number; z: number}[],
	size: number,
	seed: number
): Weed[] {
	const weeds: Weed[] = [];
	const rnd = new SeededRandom(seed);
	const segments = new Grid<{a: Point; b: Point; reach: number}>();
	const areas = new Grid<Point[]>();
	const standing = new Grid<{x: number; z: number}>();

	for (const {points, halfWidth} of roads) {
		const reach = halfWidth + Clearance;

		points.slice(1).forEach((b, i) => segments.addAround({a: points[i], b, reach}, [points[i], b], reach));
	}

	blocked.forEach(polygon => areas.addAround(polygon, polygon, Clearance));
	taken.forEach(other => standing.add(other, other.x, other.z, other.x, other.z));

	for (let i = Step / 2; i < size; i += Step) {
		for (let j = Step / 2; j < size; j += Step) {
			// The same numbers are drawn for every spot, so what stands at one does not move the others
			const [keep, a, b, c, d] = [rnd.generate(), rnd.generate(), rnd.generate(), rnd.generate(), rnd.generate()];
			const x = i + (a - 0.5) * Jitter;
			const z = j + (b - 0.5) * Jitter;

			if (
				keep >= Share || x < 0 || z < 0 || x >= size || z >= size || !wanted(x, z) ||
				Array.from(segments.find(x, z, x, z)).some(({a, b, reach}) => distance(x, z, a, b) < reach) ||
				Array.from(standing.find(x - ObjectClearance, z - ObjectClearance, x + ObjectClearance, z + ObjectClearance))
					.some(other => Math.hypot(other.x - x, other.z - z) < ObjectClearance) ||
				Array.from(areas.find(x, z, x, z)).some(polygon => isOnOrNear(x, z, polygon))
			) {
				continue;
			}

			weeds.push({x, z, rotation: c * Math.PI * 2, scale: Scale[0] + d * (Scale[1] - Scale[0])});
		}
	}

	return weeds;
}
