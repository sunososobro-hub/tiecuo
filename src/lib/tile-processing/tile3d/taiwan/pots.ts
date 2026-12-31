import SeededRandom from "~/lib/math/SeededRandom";
import RoadSpace from "~/lib/tile-processing/tile3d/taiwan/roadSpace";
import Grid from "~/lib/tile-processing/tile3d/taiwan/Grid";

// Flower pots by the walls that face a road. All sizes are in meters

/** Chance that a wall facing a road has a pot */
const PotShare = 0.35;
const WallDistance = 0.45;
/** A wall faces a road when the pot would stand within this distance of its edge */
const RoadReach = 8;
const RoadClearance = 0.4;
const MinWall = 3;

type Point = [number, number];

export interface Pot {
	x: number;
	z: number;
	rotation: number;
}

export interface PotRoad {
	points: Point[];
	halfWidth: number;
}

function distance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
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

/** Closed building outlines in, pots out. `roads` has every road and path, `size` is the side of the tile */
export function getFlowerPots(buildings: Point[][], roads: PotRoad[], size: number): Pot[] {
	const pots: Pot[] = [];
	const roadSpace = new RoadSpace(roads);
	const boxes = buildings.map(polygon => {
		const xs = polygon.map(p => p[0]);
		const zs = polygon.map(p => p[1]);

		return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
	});

	const segments = new Grid<{a: Point; b: Point; halfWidth: number}>();

	for (const {points, halfWidth} of roads) {
		points.slice(1).forEach((b, i) => segments.addAround({a: points[i], b, halfWidth}, [points[i], b], halfWidth + RoadReach));
	}

	buildings.forEach(polygon => {
		for (let i = 0; i < polygon.length - 1; i++) {
			const [[ax, az], [bx, bz]] = [polygon[i], polygon[i + 1]];
			const length = Math.hypot(bx - ax, bz - az);
			const rnd = new SeededRandom(Math.abs(Math.floor(ax * 131 + az * 17 + bx * 7 + bz * 3)));

			if (length < MinWall || rnd.generate() > PotShare) {
				continue;
			}

			const t = 0.15 + rnd.generate() * 0.7;
			let [nx, nz] = [(bz - az) / length, (ax - bx) / length];
			let x = ax + (bx - ax) * t + nx * WallDistance;
			let z = az + (bz - az) * t + nz * WallDistance;

			if (isInside(x, z, polygon)) {
				[nx, nz] = [-nx, -nz];
				x += nx * WallDistance * 2;
				z += nz * WallDistance * 2;
			}

			if (x < 0 || z < 0 || x >= size || z >= size ||
				buildings.some((other, j) => x >= boxes[j][0] && x <= boxes[j][2] &&
					z >= boxes[j][1] && z <= boxes[j][3] && isInside(x, z, other))) {
				continue;
			}

			let isFacingRoad = false;

			for (const {a, b, halfWidth} of segments.find(x, z, x, z)) {
				const gap = distance(x, z, a, b) - halfWidth;
				// The road has to be in front of the wall, not behind the building
				const isAhead = distance(x + nx, z + nz, a, b) < gap + halfWidth - 0.3;

				isFacingRoad = isFacingRoad || (gap <= RoadReach && isAhead);
			}

			if (roadSpace.gap(x, z) >= RoadClearance && isFacingRoad) {
				pots.push({x, z, rotation: Math.atan2(nx, nz)});
			}
		}
	});

	return pots;
}
