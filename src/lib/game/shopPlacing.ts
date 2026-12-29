import {clip, Corner, Side} from "./cutAway";
import {isOnRoad, RoadLine} from "./traffic";
import type {ShopBody, ShopKind} from "./shopKinds";

// Where the building of a shop stands (#243): in the wall of the house at the shop's point that looks at the street,
// in the place of that house, or in the open beside the road. Pure numbers, in map units; sizes in meters times `scale`

/** 估：店家的點離牆多遠以內才算這棟 */
const WallReach = 12;
/** 估：路離多遠以內才算面對它 */
const RoadReach = 60;
/** 估：自己的房子不超過基地的幾倍，就整棟換掉 */
const SwapArea = {wall: 2.5, own: 3, open: 3};
/** 估：比這高的樓不換掉，只改一樓 */
const SwapHeight = 24;
/** A building with more of its area than this under the new one is gone altogether */
const Swallowed = 0.6;
/** 估：牆外這幾公尺都要空著，才不會開在防火巷裡 */
const Outside = [1, 3, 5];
/** Between two shops in one wall, and between a shop and the end of the wall */
const Gap = 0.3;
const Proud = 0.1;
/** Not enough of the ground may be taken by buildings that stay */
const MaxOverlap = 0.1;

type Point = [number, number];

export interface Wall {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	/** Outward */
	nx: number;
	nz: number;
}

export interface Footprint {
	id: string;
	walls: Wall[];
	/** Triangles of the roofs seen from above: three points each */
	roofs: Point[];
	area: number;
	low: number;
	high: number;
	minX: number;
	minZ: number;
	maxX: number;
	maxZ: number;
}

export interface Rect {
	x: number;
	z: number;
	/** The way the front looks: (sin, cos) */
	rotation: number;
	half: number;
	back: number;
	edge: number;
}

export interface ShopSpot extends Rect {
	/** Buildings that make way altogether */
	swaps: string[];
	/** Buildings that lose what is inside the shop */
	cuts: string[];
	/** How far the wall it stands in is from its middle; null for a shop that stands by itself */
	street: number | null;
}

const getTurn = (ax: number, az: number, bx: number, bz: number, x: number, z: number): number => (
	(bx - ax) * (z - az) - (bz - az) * (x - ax)
);

export function isUnder(roofs: Point[], x: number, z: number): boolean {
	for (let i = 0; i + 3 <= roofs.length; i += 3) {
		const [[ax, az], [bx, bz], [cx, cz]] = [roofs[i], roofs[i + 1], roofs[i + 2]];
		const [d, e, f] = [getTurn(ax, az, bx, bz, x, z), getTurn(bx, bz, cx, cz, x, z), getTurn(cx, cz, ax, az, x, z)];

		if ((d >= 0 && e >= 0 && f >= 0) || (d <= 0 && e <= 0 && f <= 0)) {
			return true;
		}
	}

	return false;
}

function getArea(polygon: Corner[]): number {
	return Math.abs(polygon.reduce((sum, a, i) => {
		const b = polygon[(i + 1) % polygon.length];

		return sum + a[0] * b[2] - b[0] * a[2];
	}, 0)) / 2;
}

/** @param positions x, y, z of each corner, as the buildings are drawn: outward when turning left. Null for what has no roof.
 * A roof with no walls (building=roof, a gas station canopy) is a footprint too: it must make way for a shop (#357) */
export function readFootprint(id: string, positions: ArrayLike<number>, start: number, count: number, scale: number): Footprint | null {
	const footprint: Footprint = {
		id, walls: [], roofs: [], area: 0, low: Infinity, high: -Infinity, minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity
	};

	for (let i = start * 3; i + 9 <= (start + count) * 3; i += 9) {
		// every triangle of a tile in one frame: no arrays on the way (#617)
		const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
		const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
		const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
		const ux = bx - ax, uy = by - ay, uz = bz - az;
		const vx = cx - ax, vy = cy - ay, vz = cz - az;
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
		const length = Math.hypot(nx, ny, nz);

		if (length === 0) {
			continue;
		}

		footprint.low = Math.min(footprint.low, ay, by, cy);
		footprint.high = Math.max(footprint.high, ay, by, cy);
		footprint.minX = Math.min(footprint.minX, ax, bx, cx);
		footprint.maxX = Math.max(footprint.maxX, ax, bx, cx);
		footprint.minZ = Math.min(footprint.minZ, az, bz, cz);
		footprint.maxZ = Math.max(footprint.maxZ, az, bz, cz);

		if (Math.abs(ny) / length > 0.2) {
			// Seen from below are only the ceilings of arcades
			if (ny > 0) {
				footprint.roofs.push([ax, az], [bx, bz], [cx, cz]);
				footprint.area += ny / 2;
			}

			continue;
		}

		// The longest edge, seen from above
		const ab = Math.hypot(ux, uz), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(vx, vz);

		if (Math.max(ab, bc, ca) > scale) {
			const flat = Math.hypot(nx, nz);
			const normal = {nx: nx / flat, nz: nz / flat};

			footprint.walls.push(
				ab >= bc && ab >= ca ? {ax, az, bx, bz, ...normal} :
					bc >= ca ? {ax: bx, az: bz, bx: cx, bz: cz, ...normal} : {ax: cx, az: cz, bx: ax, bz: az, ...normal}
			);
		}
	}

	return footprint.roofs.length > 0 ? footprint : null;
}

/** A house that is not among the drawn triangles but known by its box: the middle of its front, looking along the rotation */
export function getHouseFootprint(
	id: string, x: number, y: number, z: number, rotation: number, width: number, depth: number, height: number
): Footprint {
	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
	const at = (across: number, along: number): Point => [x + fz * across + fx * along, z - fx * across + fz * along];
	const [a, b, c, d] = [at(-width / 2, 0), at(width / 2, 0), at(width / 2, -depth), at(-width / 2, -depth)];
	const [xs, zs] = [0, 1].map(k => [a, b, c, d].map(p => p[k]));

	return {
		id, area: width * depth, low: y, high: y + height, roofs: [a, b, c, a, c, d],
		// The other sides are shared with the neighbours or look at the back lane
		walls: [{ax: a[0], az: a[1], bx: b[0], bz: b[1], nx: fx, nz: fz}],
		minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs)
	};
}

const toWorld = ({x, z, rotation}: Rect, across: number, along: number): Point => {
	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];

	return [x + fz * across + fx * along, z - fx * across + fz * along];
};

export function toLocal({x, z, rotation}: Rect, px: number, pz: number): {across: number; along: number} {
	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];

	return {across: (px - x) * fz - (pz - z) * fx, along: (px - x) * fx + (pz - z) * fz};
}

const getCorners = (rect: Rect): Point[] => [
	toWorld(rect, -rect.half, rect.back), toWorld(rect, rect.half, rect.back),
	toWorld(rect, rect.half, rect.edge), toWorld(rect, -rect.half, rect.edge)
];

/** The upright sides of the box over the rectangle */
export function getSides({x, z, rotation, half, back, edge}: Rect): Side[] {
	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
	const across = -x * fz + z * fx;
	const along = -x * fx - z * fz;

	return [
		[-fz, 0, fx, half - across], [fz, 0, -fx, half + across],
		[fx, 0, fz, along - back], [-fx, 0, -fz, edge - along]
	];
}

/** How much of the roofs lies in the rectangle */
export function getOverlap({roofs, minX, minZ, maxX, maxZ}: Footprint, rect: Rect): number {
	const corners = getCorners(rect);
	const [xs, zs] = [0, 1].map(k => corners.map(c => c[k]));

	if (Math.max(...xs) < minX || Math.min(...xs) > maxX || Math.max(...zs) < minZ || Math.min(...zs) > maxZ) {
		return 0;
	}

	const sides = getSides(rect);
	let area = 0;

	for (let i = 0; i + 3 <= roofs.length; i += 3) {
		const triangle: Corner[] = roofs.slice(i, i + 3).map(([x, z]) => [x, 0, z]);

		area += getArea(sides.reduce((polygon, side) => polygon.length ? clip(polygon, side) : polygon, triangle));
	}

	return area;
}

/** Whether two rectangles touch: no line along a side of either keeps them apart */
export function isTouching(a: Rect, b: Rect): boolean {
	const [p, q] = [getCorners(a), getCorners(b)];

	return [a.rotation, a.rotation + Math.PI / 2, b.rotation, b.rotation + Math.PI / 2].every(angle => {
		const [ax, az] = [Math.sin(angle), Math.cos(angle)];
		const [s, t] = [p, q].map(corners => corners.map(([x, z]) => x * ax + z * az));

		return Math.max(...s) > Math.min(...t) && Math.max(...t) > Math.min(...s);
	});
}

interface RoadPoint {
	x: number;
	z: number;
	half: number;
	distance: number;
	/** The way the road runs there */
	dx: number;
	dz: number;
}

/** The nearest point of every road within reach, nearest first */
function getRoadPoints(roads: RoadLine[], x: number, z: number, reach: number): RoadPoint[] {
	return roads.map(({points, half}) => {
		const best: RoadPoint = {x: 0, z: 0, half, distance: Infinity, dx: 0, dz: 0};

		for (let i = 1; i < points.length; i++) {
			const [ax, az] = points[i - 1];
			const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
			const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
			const distance = Math.hypot(ax + dx * t - x, az + dz * t - z);

			if (distance < best.distance) {
				Object.assign(best, {x: ax + dx * t, z: az + dz * t, distance, dx, dz});
			}
		}

		return best;
	}).filter(p => p.distance - p.half < reach).sort((a, b) => (a.distance - a.half) - (b.distance - b.half));
}

export interface Town {
	buildings: Footprint[];
	roads: RoadLine[];
	/** Map units per meter */
	scale: number;
}

/**
 * One try at each step, for work over many frames (#635)
 * @param x the point of the shop on the map
 * @param taken the ground of the shops that are there already
 * @returns null when there is no good place: better no shop than one in the road
 */
export function *findShopSpot(
	x: number, z: number, {body, stands}: Pick<ShopKind, 'body' | 'stands'>, {buildings, roads, scale}: Town, taken: Rect[]
): Generator<void, ShopSpot | null> {
	const size = (value: number): number => value * scale;
	const ground = {half: size(body.platform), back: size(body.back), edge: size(body.edge)};
	const groundArea = ground.half * 2 * (ground.edge - ground.back);
	const near = buildings.filter(b => (
		b.minX < x + size(80) && b.maxX > x - size(80) && b.minZ < z + size(80) && b.maxZ > z - size(80)
	));

	const wallDistance = ({ax, az, bx, bz}: Wall): number => {
		const [dx, dz] = [bx - ax, bz - az];
		const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));

		return Math.hypot(ax + dx * t - x, az + dz * t - z);
	};

	// A roof without walls is no house to stand in or to be kept out by: the shop goes under it and it is cut away
	const own = near.filter(b => b.walls.length > 0 && isUnder(b.roofs, x, z)).sort((a, b) => a.area - b.area)[0] ??
		(stands === 'open' ? undefined : near.filter(b => b.walls.length > 0)
			.map(building => ({building, distance: Math.min(...building.walls.map(wallDistance))}))
			.filter(({distance}) => distance < size(WallReach))
			.sort((a, b) => a.distance - b.distance)[0]?.building);

	const canSwap = own !== undefined && own.area <= groundArea * SwapArea[stands] &&
		own.high - own.low < size(stands === 'wall' ? body.top + 1 : SwapHeight);

	const isFree = (rect: Rect): boolean => !taken.some(other => isTouching(rect, other));
	const isFrontOnRoad = (rect: Rect): boolean => [-1, -0.5, 0, 0.5, 1].some(k => {
		const [px, pz] = toWorld(rect, rect.half * k, rect.edge);

		return isOnRoad(roads, px, pz);
	});

	/** What happens to the houses around it, or null when it would stand in the middle of one that stays */
	const settle = (rect: Rect, isInWall: boolean, street: number | null = null): ShopSpot | null => {
		const spot: ShopSpot = {...rect, swaps: [], cuts: [], street};
		const house: Rect = {...rect, half: size(body.half)};

		for (const building of near) {
			const overlap = getOverlap(building, rect);

			if (building === own && canSwap || overlap > building.area * Swallowed) {
				spot.swaps.push(building.id);
			} else if (!isInWall && building.walls.length > 0 && overlap > groundArea * MaxOverlap) {
				return null;
			} else if (overlap > 0 && getOverlap(building, house) > 0) {
				spot.cuts.push(building.id);
			}
		}

		return spot;
	};

	if (own && stands === 'open' && !canSwap) {
		return null;
	}

	if (own && stands !== 'open') {
		const width = size(body.half + Gap) * 2;
		const others = near.filter(b => b !== own);
		// Houses of a row in one line are one long wall
		const walls = own.walls.map(wall => own.walls.length > 1 ? wall : joinRow(wall, others, size(0.5)));
		const costs: {wall: Wall; long: number; cost: number}[] = [];

		for (const wall of walls) {
			const {ax, az, bx, bz, nx, nz} = wall;
			const long = Math.hypot(bx - ax, bz - az);
			const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
			const road = getRoadPoints(roads, mx, mz, size(RoadReach))
				.filter(p => (p.x - mx) * nx + (p.z - mz) * nz > p.distance / 2)[0];
			const cost = (road ? road.distance - road.half : size(RoadReach)) + wallDistance(wall) / 2 + Math.max(0, width - long) * 2;

			costs.push({wall, long, cost});
			yield;
		}

		const choices = costs.filter(({long}) => canSwap || long > width * 0.55).sort((a, b) => a.cost - b.cost);

		for (const {wall: {ax, az, bx, bz, nx, nz}, long} of choices) {
			const [dx, dz] = [(bx - ax) / long, (bz - az) / long];
			const room = Math.max(0, long - width) / 2;
			const wanted = Math.max(-room, Math.min(room, (x - ax) * dx + (z - az) * dz - long / 2));
			const steps = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6].map(k => wanted + k * size(body.platform * 2 + Gap));

			for (const step of steps.filter(s => Math.abs(s) <= room + 1e-6)) {
				const along = long / 2 + step;
				const [wx, wz] = [ax + dx * along, az + dz * along];
				const isOpen = Outside.every(out => {
					const [px, pz] = [wx + nx * size(out), wz + nz * size(out)];

					return !others.some(b => b.walls.length > 0 && isUnder(b.roofs, px, pz));
				});

				yield;

				if (!isOpen) {
					continue;
				}

				// Where the road is close, the shop moves back into the house: an arcade is left before it
				for (let push = 0; push <= body.edge - body.front + 0.3; push += 0.4) {
					yield;

					const out = size(Proud - body.front - push);
					const rect: Rect = {x: wx + nx * out, z: wz + nz * out, rotation: Math.atan2(nx, nz), ...ground};

					if (!isFrontOnRoad(rect)) {
						const spot = isFree(rect) && settle(rect, true, canSwap ? null : -out);

						if (spot) {
							return spot;
						}

						break;
					}
				}
			}
		}

		if (isUnder(own.roofs, x, z)) {
			return null;
		}
	}

	// In the open: looking at a road, not standing in it. Both sides of it are tried, then the next road
	for (const road of getRoadPoints(roads, x, z, size(RoadReach)).slice(0, 3)) {
		const away = Math.max(road.half + ground.edge + size(0.5), road.distance);
		let [ux, uz] = [x - road.x, z - road.z];

		// A point in the middle of the road: to either side of it
		if (road.distance < size(0.5)) {
			[ux, uz] = [-road.dz, road.dx];
		}

		const length = Math.hypot(ux, uz);

		for (const turn of [1, -1]) {
			yield;

			const [nx, nz] = [-ux / length * turn, -uz / length * turn];
			const rect: Rect = {x: road.x - nx * away, z: road.z - nz * away, rotation: Math.atan2(nx, nz), ...ground};

			if (getCorners(rect).some(([px, pz]) => isOnRoad(roads, px, pz)) || isFrontOnRoad(rect) || !isFree(rect)) {
				continue;
			}

			const spot = settle(rect, false);

			if (spot) {
				return spot;
			}
		}
	}

	return null;
}

/** `findShopSpot` in one go */
export default function placeShop(...args: Parameters<typeof findShopSpot>): ShopSpot | null {
	const steps = findShopSpot(...args);
	let step = steps.next();

	while (!step.done) {
		step = steps.next();
	}

	return step.value as ShopSpot | null;
}

/** The front of a townhouse, longer by the fronts of the next houses in line with it: at most one to each side */
function joinRow(wall: Wall, others: Footprint[], slack: number): Wall {
	const {ax, az, bx, bz, nx, nz} = wall;
	const joined = {...wall};

	for (const {walls} of others) {
		if (walls.length !== 1 || walls[0].nx * nx + walls[0].nz * nz < 0.99) {
			continue;
		}

		const [next] = walls;

		if (Math.hypot(next.bx - ax, next.bz - az) < slack) {
			joined.ax = next.ax;
			joined.az = next.az;
		} else if (Math.hypot(next.ax - bx, next.az - bz) < slack) {
			joined.bx = next.bx;
			joined.bz = next.bz;
		}
	}

	return joined;
}
