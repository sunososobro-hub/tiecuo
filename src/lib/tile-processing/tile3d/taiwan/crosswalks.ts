/** Zebra crossings and stop lines on every car approach of a junction, as short lines like the drain covers. All sizes are in meters */

type Point = [number, number];

export interface CrosswalkRoad {
	points: Point[];
	halfWidth: number;
	/** Junctions are made of `CrossingClasses` only */
	roadClass: string | null;
	/** 1: traffic runs only along the points, -1: only against them */
	oneway?: number;
}

export interface Marking {
	line: [Point, Point];
	width: number;
}

const CrossingClasses = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential']);
export const BarLength = 3;
const BarWidth = 0.4;
const BarStep = 0.9;
const EdgeGap = 0.3;
const StopWidth = 0.4;
/** From the crossing to the middle of the stop line */
const StopGap = 1.2;
/** Kept between a marking and the road that crosses it */
const RoadGap = 0.3;
const MaxStart = 25;
const MaxBend = 0.25;

interface Edge {
	to: string;
	road: CrosswalkRoad;
	/** 1 along the points of the road, -1 against them */
	sense: number;
}

/** A rectangle: middle, unit direction, half length along it and half width across */
interface Box {
	x: number;
	z: number;
	dx: number;
	dz: number;
	along: number;
	across: number;
}

function getBox([ax, az]: Point, [bx, bz]: Point, width: number): Box {
	const length = Math.hypot(bx - ax, bz - az);

	return {x: (ax + bx) / 2, z: (az + bz) / 2, dx: (bx - ax) / length, dz: (bz - az) / length, along: length / 2, across: width / 2};
}

export function doMarkingsOverlap(a: Marking, b: Marking): boolean {
	const boxes = [a, b].map(({line, width}) => getBox(line[0], line[1], width));
	const [p, q] = boxes;

	return boxes.flatMap(({dx, dz}) => [[dx, dz], [-dz, dx]]).every(([nx, nz]) => {
		const reach = boxes.reduce((sum, box) =>
			sum + box.along * Math.abs(box.dx * nx + box.dz * nz) + box.across * Math.abs(box.dx * nz - box.dz * nx), 0);

		return Math.abs((p.x - q.x) * nx + (p.z - q.z) * nz) < reach - 1e-6;
	});
}

function getSegmentDistance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

const getKey = ([x, z]: Point): string => `${Math.round(x * 10)},${Math.round(z * 10)}`;

/**
 * Junctions for which `isWanted` says yes get, on each approach, bars along the road where it leaves the crossing roads,
 * and a stop line behind them on the side that drives towards the junction (on the right, as in Taiwan).
 * `size` is the side of the tile: a road cut off at its border goes on straight.
 */
export default function getCrosswalks(roads: CrosswalkRoad[], isWanted: (x: number, z: number) => boolean, size: number): Marking[] {
	const nodes = new Map<string, {point: Point; edges: Edge[]}>();
	const cars = roads.filter(road => CrossingClasses.has(road.roadClass));
	const getNode = (point: Point): {point: Point; edges: Edge[]} => {
		const key = getKey(point);

		if (!nodes.has(key)) {
			nodes.set(key, {point, edges: []});
		}

		return nodes.get(key);
	};

	for (const road of cars) {
		for (let i = 0; i < road.points.length - 1; i++) {
			const [a, b] = [road.points[i], road.points[i + 1]];

			if (getKey(a) !== getKey(b)) {
				getNode(a).edges.push({to: getKey(b), road, sense: 1});
				getNode(b).edges.push({to: getKey(a), road, sense: -1});
			}
		}
	}

	const markings: Marking[] = [];

	for (const [key, {point, edges}] of nodes) {
		const [cx, cz] = point;

		if (edges.length < 3 || cx < 0 || cz < 0 || cx >= size || cz >= size || !isWanted(cx, cz)) {
			continue;
		}

		for (const edge of edges) {
			// The approach: on through plain nodes until the next junction or the end of the road
			const path: Point[] = [point];
			let [previous, step] = [key, edge];
			let length = 0;

			while (step && length < MaxStart + BarLength + StopGap + StopWidth) {
				const next = nodes.get(step.to);
				const last = path[path.length - 1];
				length += Math.hypot(next.point[0] - last[0], next.point[1] - last[1]);
				path.push(next.point);
				const from = previous;
				previous = step.to;
				step = next.edges.length === 2 ? next.edges.find(other => other.to !== from) : null;
			}

			const [endX, endZ] = path[path.length - 1];
			const isCut = endX <= 0.5 || endZ <= 0.5 || endX >= size - 0.5 || endZ >= size - 0.5;

			if (isCut && nodes.get(previous).edges.length === 1) {
				const [bx, bz] = path[path.length - 2];
				const far = MaxStart * 2 / Math.hypot(endX - bx, endZ - bz);
				path.push([endX + (endX - bx) * far, endZ + (endZ - bz) * far]);
			}

			const at = (distance: number): Point => {
				for (let i = 0; i < path.length - 1; i++) {
					const [[ax, az], [bx, bz]] = [path[i], path[i + 1]];
					const segment = Math.hypot(bx - ax, bz - az);

					if (distance <= segment) {
						return [ax + (bx - ax) * distance / segment, az + (bz - az) * distance / segment];
					}

					distance -= segment;
				}

				return null;
			};

			const {road, sense} = edge;
			const half = road.halfWidth - EdgeGap;
			const count = Math.floor((half * 2 - BarWidth) / BarStep) + 1;
			const others = cars.filter(other => other !== road);

			if (count < 2) {
				continue;
			}

			for (let start = 0; start <= MaxStart; start += 0.5) {
				const total = BarLength + StopGap + StopWidth / 2;
				const [near, middle, far] = [at(start), at(start + total / 2), at(start + total)];

				if (!far) {
					break;
				}

				const chord = Math.hypot(far[0] - near[0], far[1] - near[1]);
				const [dx, dz] = [(far[0] - near[0]) / chord, (far[1] - near[1]) / chord];

				if (getSegmentDistance(middle[0], middle[1], near, far) > MaxBend) {
					continue;
				}

				const place = (along: number, side: number): Point => [near[0] + dx * along + dz * side, near[1] + dz * along - dx * side];
				const isOnOtherRoad = [0, BarLength / 2, BarLength].some(along => [-half, -half / 2, 0, half / 2, half].some(side => {
					const [x, z] = place(along, side);

					return others.some(other => other.points.slice(1).some(
						(b, i) => getSegmentDistance(x, z, other.points[i], b) < other.halfWidth + RoadGap
					));
				}));

				if (isOnOtherRoad) {
					continue;
				}

				const set: Marking[] = [];

				for (let i = 0; i < count; i++) {
					const side = (i - (count - 1) / 2) * BarStep;
					set.push({line: [place(0, side), place(BarLength, side)], width: BarWidth});
				}

				// `side` grows to the right of who drives towards the junction. `sense` 1: the approach leads along the points
				if (!road.oneway || road.oneway !== sense) {
					const behind = BarLength + StopGap;
					set.push({line: [place(behind, road.oneway ? -half : 0.1), place(behind, half)], width: StopWidth});
				}

				if (set.some(a => markings.some(b => doMarkingsOverlap(a, b)))) {
					continue;
				}

				markings.push(...set);
				break;
			}
		}
	}

	return markings;
}
