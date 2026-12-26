/** Traffic lights where OpenStreetMap has `highway=traffic_signals` (issue #212). All sizes are in meters */

type Point = [number, number];

export interface SignalRoad {
	points: Point[];
	halfWidth: number;
	roadClass: string | null;
	/** 1: traffic runs only along the points, -1: only against them */
	oneway?: number;
}

export interface TrafficLight {
	x: number;
	z: number;
	/** The lamps face this way (towards the traffic coming), the arm reaches over the lane on their left as drivers see it */
	rotation: number;
}

/** A signal this near a road belongs to it */
const OnRoad = 2;
/** From the kerb to the pole */
const KerbGap = 0.5;
/** Two poles this close and facing about the same way are one */
const Same = 6;

interface Arm {
	/** Unit direction from the signal outwards along the road */
	dx: number;
	dz: number;
	road: SignalRoad;
	/** Traffic on this arm drives towards the signal */
	isEntering: boolean;
}

function project(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): [number, number, number] {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return [ax + dx * t, az + dz * t, Math.hypot(x - ax - dx * t, z - az - dz * t)];
}

/** The ways the roads leave the signal: two where it passes through one, three or four at a junction */
function getArms(x: number, z: number, roads: SignalRoad[]): Arm[] {
	const arms: Arm[] = [];

	for (const road of roads) {
		for (let i = 1; i < road.points.length; i++) {
			const [a, b] = [road.points[i - 1], road.points[i]];

			if (project(x, z, a, b)[2] > OnRoad) {
				continue;
			}

			for (const [end, sense] of <[Point, number][]>[[b, 1], [a, -1]]) {
				const length = Math.hypot(end[0] - x, end[1] - z);

				if (length < OnRoad) {
					continue;
				}

				const [dx, dz] = [(end[0] - x) / length, (end[1] - z) / length];
				const isEntering = (road.oneway || 0) !== sense;

				// The next segment of the same road says the same again
				const twin = arms.find(arm => arm.dx * dx + arm.dz * dz > 0.9);

				if (!twin) {
					arms.push({dx, dz, road, isEntering});
				}
			}
		}
	}

	return arms;
}

/**
 * One pole for each way traffic reaches a signal, on the right of the road as in Taiwan and never on any road or
 * against a wall. At a junction it stands on the far side, where the driver looks for it.
 */
export default function getTrafficLights(
	signals: Point[], roads: SignalRoad[], isBlocked: (x: number, z: number) => boolean, size: number
): TrafficLight[] {
	const cars = roads.filter(road => road.roadClass !== null);
	const lights: (TrafficLight & {fx: number; fz: number})[] = [];
	const isOnRoad = (x: number, z: number): boolean => roads.some(road => road.points.some((b, i) =>
		i > 0 && project(x, z, road.points[i - 1], b)[2] < road.halfWidth + KerbGap - 0.05));

	for (const [x, z] of signals) {
		if (x < 0 || z < 0 || x >= size || z >= size) {
			continue;
		}

		const arms = getArms(x, z, cars);

		for (const arm of arms) {
			if (!arm.isEntering) {
				continue;
			}

			// Travel direction and the right of it
			const [tx, tz] = [-arm.dx, -arm.dz];
			const [rx, rz] = [-tz, tx];
			const crossing = arms.length > 2 ?
				Math.max(...arms.filter(other => Math.abs(other.dx * tx + other.dz * tz) < 0.8).map(o => o.road.halfWidth), 0) : 0;
			const along = crossing > 0 ? crossing + 1 : 0;

			// Further out while the place is taken by a side road, a wall or water
			search: for (const forward of [along, along + 1.5, along + 3]) {
				for (const side of [0, 1, 2]) {
					const offset = arm.road.halfWidth + KerbGap + side;
					const px = x + tx * forward + rx * offset;
					const pz = z + tz * forward + rz * offset;

					if (isOnRoad(px, pz) || isBlocked(px, pz)) {
						continue;
					}

					if (!lights.some(o => Math.hypot(o.x - px, o.z - pz) < Same && o.fx * -tx + o.fz * -tz > 0.7)) {
						lights.push({x: px, z: pz, rotation: Math.atan2(-tx, -tz), fx: -tx, fz: -tz});
					}

					break search;
				}
			}
		}
	}

	return lights.map(({x, z, rotation}) => ({x, z, rotation}));
}
