import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";
import SeededRandom from "~/lib/math/SeededRandom";
import {HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {ShopSignCount} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";

// Ground floor fronts of townhouses: rolling shutters on the wall which faces the road. Only in the test area
// (docs/test-area.md) for now. Sizes are in meters; x and z of points are in map units (meters times the Mercator scale)

export type Point = [number, number];

const MaxLevels = 5;
const PlainKinds = [undefined, 'yes', 'house', 'terrace', 'residential', 'detached', 'semidetached_house', 'apartments'];
const ShopKinds = ['retail', 'commercial', 'mixed', 'shop', 'kiosk'];
const BayWidth = 3.6;
const Pier = 0.25;
const MinEdge = 2;
const MinShutterHeight = 1.8;
/** One storey and no more, however high the floor of the house is over the ground at this wall (#944) */
const MaxShutterHeight = 4;
/** Off the wall, so the two don't flicker */
const Offset = 0.04;
/** Above the ground; also keeps the panel from being taken for a wall when the house is opened (openBuilding) */
const Lift = 0.08;
export const ShutterColors = [0x9DA3A6, 0xC9C7BF, 0x6F8F7C, 0x5C7794, 0x8C6A55];
/** The bare wall beside a shutter: the windows painted on the house do not show through there (#1169) */
export const CementColor = 0xB9B6AE;

export interface ShutterPanel {
	a: Point;
	b: Point;
	bottomA: number;
	bottomB: number;
	top: number;
	/** Outward */
	normal: Point;
	color: number;
	/** No shutter: bare wall */
	isPlain?: boolean;
}

/** Signs on the wall over the shutters of a house without an arcade, one for each house width of it */
export interface WallSign {
	x: number;
	y: number;
	z: number;
	rotation: number;
	scale: number;
	sign: number;
}

const isHome = (d: VectorAreaDescriptor): boolean => d.type === 'building' && d.buildingWindows &&
	!d.label && [...PlainKinds, ...ShopKinds].includes(d.buildingKind) && !d.buildingMinHeight;

export const hasShopFront = (d: VectorAreaDescriptor): boolean => isHome(d) && d.buildingLevels <= MaxLevels;

/** A taller block of flats: shops in an arcade where it stands along a road, nothing else (#91) */
export const hasTallShopFront = (d: VectorAreaDescriptor): boolean => isHome(d) && d.buildingLevels > MaxLevels;

/** The map says it is a home or a shop: it is not part of the school or factory next to it */
export const isTownKind = (kind: string | undefined): boolean =>
	kind !== undefined && kind !== 'yes' && [...PlainKinds, ...ShopKinds].includes(kind);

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
	// One shop for each house width, and one shutter for each shop (#1169)
	const count = Math.max(1, Math.round(length / HouseWidth));
	const pier = Math.min(Pier, length / count / 8);
	const at = (t: number): Point => [
		a[0] + (b[0] - a[0]) * t + normal[0] * Offset * scale,
		a[1] + (b[1] - a[1]) * t + normal[1] * Offset * scale
	];
	const panels: ShutterPanel[] = [];
	const height = Math.min(MaxShutterHeight, Math.max(MinShutterHeight, storey));

	const add = (t0: number, t1: number, isPlain: boolean): void => {
		const groundLeft = groundA + (groundB - groundA) * t0 + Lift;
		const groundRight = groundA + (groundB - groundA) * t1 + Lift;
		const highest = Math.max(groundLeft, groundRight);
		// On the low side of a slope the floor of the house is storeys above: the shutter stays on the ground,
		// the wall over it is drawn like that of the floors upstairs
		const reach = Math.min(floor, Math.min(groundLeft, groundRight)) + height;
		const top = Math.min(Math.max(reach, highest + MinShutterHeight), wallTop - 0.1);
		// Ground too steep for one bay: the low corner ends on a plinth
		const bottomA = Math.max(groundLeft, top - height);
		const bottomB = Math.max(groundRight, top - height);

		if (top - highest < MinShutterHeight) {
			return;
		}

		const color = isPlain ? CementColor : ShutterColors[id % ShutterColors.length];

		panels.push({a: at(t0), b: at(t1), bottomA, bottomB, top, normal, color, isPlain});
	};

	for (let n = 0; n < count; n++) {
		const [from, to] = [n / count, (n + 1) / count];
		const margin = Math.max(pier, (length / count - BayWidth) / 2) / length;

		add(from, from + margin, true);
		add(from + margin, to - margin, false);
		add(to - margin, to, true);
	}

	return panels;
}

/** Shutters further than this from a road (its edge) belong to a home or a yard: no shop, no sign */
const SignRoadGap = 14;
const SignShare = 0.8;
/** Some of the shops in a long building stand empty */
const EmptyShare = 0.25;
/** In the sign models: bottom and top of the board */
const [BoardBottom, BoardTop] = [2.72, 3.56];

/** `panels` are the shutters of one house, `roads` are streets, with half their width in meters */
export function getWallSigns(
	{panels, roads, scale, wallTop, id}: {
		panels: ShutterPanel[]; roads: {points: Point[]; halfWidth: number}[]; scale: number; wallTop: number; id: number;
	}
): WallSign[] {
	if (panels.length === 0) {
		return [];
	}

	const [{a, normal}, {b}] = [panels[0], panels[panels.length - 1]];
	const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
	const gap = Math.min(...roads.map(({points, halfWidth}) => getRoadDistance(middle, normal, [points]) / scale - halfWidth));
	const rnd = new SeededRandom(id + 77);

	if (gap > SignRoadGap || rnd.generate() > SignShare) {
		return [];
	}

	const length = Math.hypot(b[0] - a[0], b[1] - a[1]) / scale;
	const count = Math.max(1, Math.round(length / HouseWidth));
	const size = Math.min(1, length / count / HouseWidth);
	// Right above the shutters, but not higher than the wall
	const base = Math.min(Math.max(...panels.map(p => p.top)), wallTop - (BoardTop - BoardBottom) * size) - BoardBottom * size;
	const first = Math.floor(rnd.generate() * ShopSignCount);
	const signs: WallSign[] = [];

	for (let k = 0; k < count; k++) {
		if (count > 1 && rnd.generate() < EmptyShare) {
			continue;
		}

		const t = (k + 0.5) / count;

		signs.push({
			x: a[0] + (b[0] - a[0]) * t, y: base, z: a[1] + (b[1] - a[1]) * t,
			rotation: Math.atan2(normal[0], normal[1]), scale: size, sign: (first + k * 5) % ShopSignCount
		});
	}

	return signs;
}
