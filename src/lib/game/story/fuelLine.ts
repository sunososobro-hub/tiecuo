// The vehicles that queue at the roadside before a filling station in the survival story (#1148, W3). Pure numbers
import {CarKinds, pickCarKind} from "../cars";
import {Lane, place, Placed, ScooterKinds, Vehicle} from "../traffic";

export interface Waiting extends Placed {
	vehicle: Vehicle;
}

/** 估：路離加油站多遠以內才算在它前面，公尺 */
const RoadReach = 32;
/** 估：車跟車之間，公尺 */
const Gap = 1.3;
const ScooterLength = 1.9;
const ScooterShare = 0.35;

interface Approach {
	lane: Lane;
	forward: boolean;
	/** Metres driven along the lane up to the station */
	s: number;
	away: number;
}

/** Where a road comes nearest to the point, and the way to drive there with the station on the right */
function getApproach(lane: Lane, x: number, z: number, scale: number): Approach | null {
	const {points, oneway, isBridge} = lane.road;
	let best: {at: number; away: number; isRight: boolean} = null;
	let gone = 0;

	for (let i = 1; i < points.length; i++) {
		const [ax, az] = points[i - 1];
		const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
		const size = Math.hypot(dx, dz);
		const t = size > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / size ** 2)) : 0;
		const away = Math.hypot(ax + dx * t - x, az + dz * t - z) / scale;

		if (!best || away < best.away) {
			// with x east and z south, the right of somebody heading (dx, dz) is (-dz, dx)
			best = {at: gone + size * t / scale, away, isRight: (x - ax) * -dz + (z - az) * dx > 0};
		}

		gone += size / scale;
	}

	if (!best || isBridge || best.away > RoadReach) {
		return null;
	}

	const forward = oneway || best.isRight;

	return {lane, forward, s: forward ? best.at : lane.length - best.at, away: best.away};
}

/** At the kerb of the road before the station, the first one at its entrance and the others behind it. The same ones each time */
export function planFuelLine(lanes: readonly Lane[], id: number, x: number, z: number, scale: number, most: number): Waiting[] {
	const found = lanes
		.map(lane => getApproach(lane, x, z, scale))
		.filter(Boolean)
		// a road that ends right there has no room for a line
		.sort((a, b) => a.away - Math.min(40, a.s) - (b.away - Math.min(40, b.s)))[0];

	if (!found) {
		return [];
	}

	let seed = Math.abs(id * 16807 + 11) % 2147483646 + 1;
	const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
	random();
	random();

	const waiting: Waiting[] = [];
	let front = found.s;

	while (waiting.length < most) {
		const isScooter = random() < ScooterShare;
		const kind = isScooter ? Math.floor(random() * ScooterKinds) : pickCarKind(found.lane.road.rank, random(), false);
		const length = isScooter ? ScooterLength : CarKinds[kind].length;
		const s = front - length / 2;

		if (s - length / 2 < 0) {
			break;
		}

		const vehicle: Vehicle = {
			type: isScooter ? 'scooter' : 'car', kind, paint: isScooter ? 0 : Math.floor(random() * CarKinds[kind].paints.length),
			rider: waiting.length * 5 + id % 7, length, s, forward: found.forward, left: true, askew: 0
		};

		waiting.push({vehicle, ...place(found.lane, vehicle, scale, true)});
		front -= length + Gap;
	}

	return waiting;
}
