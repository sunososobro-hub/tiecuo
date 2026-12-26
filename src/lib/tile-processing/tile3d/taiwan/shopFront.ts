import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

// Ground floor fronts of townhouses: rolling shutters on the wall which faces the road. Only in the test area
// (docs/test-area.md) for now. Sizes are in meters; x and z of points are in map units (meters times the Mercator scale)

export type Point = [number, number];

const MaxLevels = 5;
const PlainKinds = [undefined, 'yes', 'house', 'terrace', 'residential', 'detached', 'semidetached_house', 'apartments'];
const BayWidth = 3.6;
const Pier = 0.25;
const MinEdge = 2;
const MinShutterHeight = 1.8;
/** Off the wall, so the two don't flicker */
const Offset = 0.04;
/** Above the ground; also keeps the panel from being taken for a wall when the house is opened (openBuilding) */
const Lift = 0.08;
const Colors = [0x9DA3A6, 0xC9C7BF, 0x6F8F7C, 0x5C7794, 0x8C6A55];

export interface ShutterPanel {
	a: Point;
	b: Point;
	bottomA: number;
	bottomB: number;
	top: number;
	/** Outward */
	normal: Point;
	color: number;
}

const isHome = (d: VectorAreaDescriptor): boolean => d.type === 'building' && d.buildingWindows &&
	!d.label && PlainKinds.includes(d.buildingKind) && !d.buildingMinHeight;

export const hasShopFront = (d: VectorAreaDescriptor): boolean => isHome(d) && d.buildingLevels <= MaxLevels;

/** A taller block of flats: shops in an arcade where it stands along a road, nothing else (#91) */
export const hasTallShopFront = (d: VectorAreaDescriptor): boolean => isHome(d) && d.buildingLevels > MaxLevels;

function getRoadDistance([x, z]: Point, [nx, nz]: Point, roads: Point[][]): number {
	let best = Infinity;

	for (const road of roads) {
		for (let i = 1; i < road.length; i++) {
			const [ax, az] = road[i - 1];
			const dx = road[i][0] - ax;
			const dz = road[i][1] - az;
			const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
			const px = ax + dx * t - x;
			const pz = az + dz * t - z;
			const distance = Math.hypot(px, pz);

			// Only roads in front of the wall count
			if (distance < best && px * nx + pz * nz > distance / 2) {
				best = distance;
			}
		}
	}

	return best;
}

/**
 * Shutters for the ground floor of one house. The ring is the outer outline in the order the walls are built from,
 * ground[i] is the terrain height at ring[i]. The wall nearest to a road in front of it gets them, or the longest
 * wall if no wall faces a road
 */
export default function getShopFront(
	{ring, ground, roads, scale, floor, storey, wallTop, id}: {
		ring: Point[];
		ground: number[];
		roads: Point[][];
		scale: number;
		/** Where the walls start */
		floor: number;
		/** Height of the ground floor, which the shutters cover */
		storey: number;
		wallTop: number;
		id: number;
	}
): ShutterPanel[] {
	const edges = ring.map((a, i) => {
		const b = ring[(i + 1) % ring.length];
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]) / scale;
		const normal: Point = [(b[1] - a[1]) / (length * scale || 1), -(b[0] - a[0]) / (length * scale || 1)];
		const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

		return {a, b, i, length, normal, road: getRoadDistance(middle, normal, roads)};
	}).filter(e => e.length > 0);

	const facing = edges.filter(e => e.length >= MinEdge && e.road < Infinity).sort((a, b) => a.road - b.road);
	const front = facing[0] ?? edges.sort((a, b) => b.length - a.length)[0];

	if (!front) {
		return [];
	}

	const {a, b, i, length, normal} = front;
	const groundA = ground[i] ?? floor;
	const groundB = ground[(i + 1) % ring.length] ?? floor;
	const count = Math.max(1, Math.round(length / BayWidth));
	const pier = Math.min(Pier, length / count / 8);
	const at = (t: number): Point => [
		a[0] + (b[0] - a[0]) * t + normal[0] * Offset * scale,
		a[1] + (b[1] - a[1]) * t + normal[1] * Offset * scale
	];
	const panels: ShutterPanel[] = [];

	for (let n = 0; n < count; n++) {
		const t0 = n / count + pier / length;
		const t1 = (n + 1) / count - pier / length;
		const bottomA = groundA + (groundB - groundA) * t0 + Lift;
		const bottomB = groundA + (groundB - groundA) * t1 + Lift;
		const highest = Math.max(bottomA, bottomB);
		const top = Math.min(Math.max(floor + storey, highest + MinShutterHeight), wallTop - 0.1);

		if (top - highest < MinShutterHeight) {
			continue;
		}

		panels.push({a: at(t0), b: at(t1), bottomA, bottomB, top, normal, color: Colors[id % Colors.length]});
	}

	return panels;
}
