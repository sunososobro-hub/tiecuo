import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

// Scooters in rows along the streets of a harbour (#905), side by side and across the kerb as everywhere (#185). Only from what
// the map has: basins and ports, roads, buildings, water. All sizes are in meters

type Point = [number, number];

/** A road this near a basin or a port is a street of the harbour */
const HarbourReach = 40;
/** From one scooter of a row to the next: the width of a bay */
const Step = 0.8;
/** One row every so often, and the share of those places that is taken */
const Spacing = 17;
const Share = 0.55;
const [LeastInRow, MostInRow] = [3, 8];
/** From the edge of the road to the middle of a bay 2 m deep */
const Offset = 1.1;
const CornerClearance = 7;
const Roads = ['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service'];

export interface HarbourScooter {
	x: number;
	z: number;
	rotation: number;
	/** One meter to the side within the row, and one away from the road */
	across: Point;
	along: Point;
	/** The bay before it is taken: they share a line */
	isShared: boolean;
}

export interface HarbourSurroundings {
	roads: {points: Point[]; halfWidth: number; roadClass: string | null}[];
	/** Closed outlines */
	harbours: Point[][];
	/** Holes are outlines inside of outlines */
	water: Point[][];
	walls: Point[][];
	taken: {x: number; z: number}[];
	size: number;
}

/** 0 to 1, the same for the same place every time */
function getChance(x: number, z: number, salt: number): number {
	const value = Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233 + salt * 37.719) * 43758.5453;

	return value - Math.floor(value);
}

function getGap(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

export default function getHarbourScooters({roads, harbours, water, walls, taken, size}: HarbourSurroundings): HarbourScooter[] {
	const segments = new Grid<{a: Point; b: Point; reach: number}>();
	const houses = new Grid<Point[]>();
	const standing = new Grid<{x: number; z: number}>();
	const scooters: HarbourScooter[] = [];

	roads.forEach(({points, halfWidth}) => points.slice(1)
		.forEach((b, i) => segments.addAround({a: points[i], b, reach: halfWidth}, [points[i], b], halfWidth)));
	walls.forEach(outline => houses.addAround(outline, outline, 1));
	taken.forEach(other => standing.add(other, other.x, other.z, other.x, other.z));

	const isNearHarbour = (x: number, z: number): boolean => harbours.some(outline => isInsidePolygon(x, z, outline) ||
		outline.some((b, i) => i > 0 && getGap(x, z, outline[i - 1], b) < HarbourReach));
	const isWater = (x: number, z: number): boolean => water.filter(outline => isInsidePolygon(x, z, outline)).length % 2 === 1;
	const isFree = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < size && z < size && !isWater(x, z) &&
		!Array.from(segments.find(x, z, x, z)).some(({a, b, reach}) => getGap(x, z, a, b) < reach) &&
		!Array.from(houses.find(x, z, x, z)).some(outline => isInsidePolygon(x, z, outline) ||
			outline.some((b, i) => i > 0 && getGap(x, z, outline[i - 1], b) < 0.4));

	for (const road of roads) {
		if (!Roads.includes(road.roadClass)) {
			continue;
		}

		let position = CornerClearance;

		for (let i = 0; i < road.points.length - 1; i++) {
			const [[ax, az], [bx, bz]] = [road.points[i], road.points[i + 1]];
			const length = Math.hypot(bx - ax, bz - az);
			const [dx, dz] = [(bx - ax) / length, (bz - az) / length];

			for (; position < length; position += Spacing) {
				for (const side of [1, -1]) {
					const [nx, nz] = [-dz * side, dx * side];
					const startX = ax + dx * position + nx * (road.halfWidth + Offset);
					const startZ = az + dz * position + nz * (road.halfWidth + Offset);

					if (getChance(startX, startZ, side) >= Share || !isNearHarbour(startX, startZ)) {
						continue;
					}

					const count = LeastInRow + Math.floor(getChance(startX, startZ, 5) * (MostInRow - LeastInRow + 1));
					let isShared = false;

					for (let k = 0; k < count && position + k * Step < length; k++) {
						const [x, z] = [startX + dx * k * Step, startZ + dz * k * Step];
						// The whole bay, and nothing else in it
						const fits = [[0, 0], [-0.4, -1], [0.4, -1], [0.4, 1], [-0.4, 1]]
							.every(([u, v]) => isFree(x + dx * u + nx * v, z + dz * u + nz * v)) &&
							!Array.from(standing.find(x - 1, z - 1, x + 1, z + 1))
								.some(other => Math.hypot(other.x - x, other.z - z) < Step - 0.01);

						if (!fits) {
							isShared = false;
							continue;
						}

						// The head away from the road, as before the shops
						const scooter: HarbourScooter = {
							x, z, rotation: Math.atan2(nx, nz) + (getChance(x, z, 9) - 0.5) * 0.1,
							across: [dx, dz], along: [nx, nz], isShared
						};

						scooters.push(scooter);
						standing.add(scooter, x, z, x, z);
						isShared = true;
					}
				}
			}

			position -= length;
		}
	}

	return scooters;
}
