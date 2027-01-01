import {finish} from "~/lib/steps";
import {isOnFloor, OpenedBuilding, RoomWall, WallThickness} from "./openBuilding";
// The sample street's room types and sizes, with what a home on the map has besides (#195)
import {createRandom, ROOMS, SIZES} from "../../../street/interior";
import createShutInMeter from "./wayOut";

// What stands on an opened ground floor: a room type and furniture against the walls, decided by the building's seed.
// Pure data in the tile's map units, so it can be tested without a renderer

export const GroundRooms = ['雜貨店', '服飾店', '小吃店', '倉庫', '客廳', '臥室', '廚房', '書房'];

/** Behind the shop or the living room, and upstairs */
export const BackRooms = ['廚房', '儲藏室', '浴室'];
export const UpperRooms = ['臥室', '臥室', '客廳', '書房', '浴室', '儲藏室'];

/** width, depth, height in meters; the depth is twice what reaches farthest from the model's middle */
export const Sizes: Record<string, number[]> = {
	...(SIZES as Record<string, number[]>),
	sofa: [1.94, 0.87, 0.85], coffee_table: [1.1, 0.6, 0.58], tv_cabinet: [1.62, 0.52, 1.3],
	altar_table: [1.69, 0.86, 2.18], fridge: [0.68, 0.75, 1.74]
};

/** room type: [must have, may have] */
export const Rooms: Record<string, string[][]> = {
	...(ROOMS as unknown as Record<string, string[][]>),
	客廳: [['altar_table', 'sofa', 'tv_cabinet', 'coffee_table'], ['bookcase', 'folding_screen']],
	廚房: [['kitchen_counter', 'fridge', 'round_table'], ['kitchen_cupboard']]
};

/** Between a sofa and its coffee table, meters */
const TableGap = 0.35;

export interface Furniture {
	model: string;
	room: string;
	x: number;
	z: number;
	/** Turn around the vertical, the model's front faces +z at 0 */
	heading: number;
	/** The rectangle it takes on the floor */
	corners: number[][];
	height: number;
	/** Drawn so many times as large as its model, if not just as large */
	size?: number;
}

const Gap = 0.05;
const Tries = 80;
/** Meters between the places tried one by one */
const SearchStep = 0.1;
const MayChance = 0.55;
/** A room this much bigger, in square meters, gets the optional furniture once more */
const BigRoom = 60;
/** Kept free inside the door: the open leaf and the way in, meters */
const EntranceHalfWidth = 1.5;
const EntranceDepth = 2.4;

/** Whether a line along one of the first two sides of `shape` keeps the two apart */
function isApart(shape: number[][], a: number[][], b: number[][]): boolean {
	for (let i = 0; i < 2; i++) {
		const nx = shape[i + 1][1] - shape[i][1];
		const nz = shape[i][0] - shape[i + 1][0];
		let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;

		for (const point of a) {
			const d = point[0] * nx + point[1] * nz;

			a0 = Math.min(a0, d);
			a1 = Math.max(a1, d);
		}

		for (const point of b) {
			const d = point[0] * nx + point[1] * nz;

			b0 = Math.min(b0, d);
			b1 = Math.max(b1, d);
		}

		if (!(a0 < b1 && b0 < a1)) {
			return true;
		}
	}

	return false;
}

/** Do two rectangles overlap: separating axes along their sides */
const overlaps = (a: number[][], b: number[][]): boolean => !isApart(a, a, b) && !isApart(b, a, b);

/** A rectangle from the middle of its back side, going the way (inX, inZ) */
function rectangle(x: number, z: number, inX: number, inZ: number, halfWidth: number, depth: number): number[][] {
	const sx = inZ * halfWidth, sz = -inX * halfWidth;
	const fx = inX * depth, fz = inZ * depth;

	return [[x - sx, z - sz], [x + sx, z + sz], [x + sx + fx, z + sz + fz], [x - sx + fx, z - sz + fz]];
}

const wallLength = ({ax, az, bx, bz}: RoomWall): number => Math.hypot(bx - ax, bz - az);

/** Does the rectangle stay inside the house and clear of every wall */
function fits(corners: number[][], interior: OpenedBuilding, scale: number): boolean {
	const middle = [0, 1].map(k => (corners[0][k] + corners[2][k]) / 2);

	return [...corners, middle].every(([x, z]) => isOnFloor(x, z, interior.floor)) &&
		// a wall of a concave house must not cut through it
		interior.walls.every(wall => {
			const x = wall.inX * WallThickness * scale, z = wall.inZ * WallThickness * scale;
			const band = [[wall.ax, wall.az], [wall.bx, wall.bz], [wall.bx + x, wall.bz + z], [wall.ax + x, wall.az + z]];

			return !overlaps(corners, band);
		});
}

/**
 * @param scale map units in one meter
 * @param rooms what the room may be
 * @param extra put in after everything else, which therefore stands where it stood without them
 */
export default function furnish(interior: OpenedBuilding, seed: number, scale: number, rooms: string[] = GroundRooms): Furniture[] {
	return finish(furnishInSteps(interior, seed, scale, rooms));
}

/** The same, a place at a time */
export function *furnishInSteps(
	interior: OpenedBuilding, seed: number, scale: number, rooms: string[] = GroundRooms, extra: string[] = [],
	// map units in one real meter, only for telling a big room
	meter: number = scale,
	// nothing but the extra: the room is furnished already, and what stands in it is in `taken`
	isOnlyExtra: boolean = false
): Generator<void, Furniture[]> {
	const random = createRandom(seed);
	const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
	const room = pick(rooms);
	const [must, may] = Rooms[room];
	const area = interior.floor.reduce((sum, [a, b, c]) => (
		sum + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
	), 0) / meter ** 2;
	const optional = area > BigRoom ? [...may, ...may] : may;
	const wanted = isOnlyExtra ? extra : [...must, ...optional.filter(() => random() < MayChance), ...extra];
	const firstExtra = wanted.length - extra.length;
	const {door} = interior;
	const entrance = door && rectangle(door.x, door.z, door.inX, door.inZ, EntranceHalfWidth * scale, EntranceDepth * scale);
	const items: Furniture[] = [];
	const getShutIn = createShutInMeter(interior, scale);
	let shutIn = getShutIn(interior.taken ?? []);
	const total = interior.walls.reduce((sum, wall) => sum + wallLength(wall), 0);
	const headroom = interior.ceilingHeight - interior.floorHeight;

	for (const [n, model] of wanted.entries()) {
		const [width, depth, height] = Sizes[model].map(v => v * scale);

		if (height > headroom) {
			continue;
		}

		/** Puts it with the middle of its back at x, z, facing (inX, inZ), if there is room */
		const tryAt = (x: number, z: number, inX: number, inZ: number, isLastResort: boolean = false): boolean => {
			const corners = rectangle(x, z, inX, inZ, width / 2, depth);

			if (!fits(corners, interior, scale) || entrance && overlaps(corners, entrance) ||
				[...items.map(o => o.corners), ...interior.taken ?? [], ...(isLastResort ? [] : interior.avoided ?? [])].some(o => overlaps(corners, o))) {
				return false;
			}

			// nor where it would shut somebody into a part of the room (#810)
			const after = getShutIn([...items.map(o => o.corners), ...interior.taken ?? [], corners]);

			if (after > shutIn) {
				return false;
			}

			shutIn = after;
			items.push({
				model,
				room,
				x: x + inX * depth / 2,
				z: z + inZ * depth / 2,
				heading: Math.atan2(inX, inZ),
				corners,
				height
			});

			return true;
		};

		const sofa = items.find(item => item.model === 'sofa');

		// The coffee table stands in front of the sofa, not against a wall
		if (model === 'coffee_table' && sofa) {
			const inX = Math.sin(sofa.heading), inZ = Math.cos(sofa.heading);
			const off = (Sizes.sofa[1] / 2 + TableGap) * scale;

			if (tryAt(sofa.x + inX * off, sofa.z + inZ * off, inX, inZ)) {
				continue;
			}
		}

		let isPlaced = false;

		for (let attempt = isOnlyExtra ? Tries : 0; attempt < Tries && !isPlaced; attempt++) {
			let at = random() * total;
			const wall = interior.walls.find(w => (at -= wallLength(w)) < 0) ?? interior.walls[0];
			const length = wallLength(wall);

			// The television looks at the sofa, if it can be had
			if (model === 'tv_cabinet' && sofa && attempt < Tries / 2 &&
				wall.inX * Math.sin(sofa.heading) + wall.inZ * Math.cos(sofa.heading) > -0.9) {
				continue;
			}

			if (length < width + Gap * 2) {
				continue;
			}

			const t = (width / 2 + Gap + random() * (length - width - Gap * 2)) / length;
			const off = (WallThickness + Gap) * scale;
			const x = wall.ax + (wall.bx - wall.ax) * t + wall.inX * off;
			const z = wall.az + (wall.bz - wall.az) * t + wall.inZ * off;

			isPlaced = tryAt(x, z, wall.inX, wall.inZ);
			yield;
		}

		// What a room must have is looked for along every wall when chance did not find the place, in the end also where it is in the way
		for (let i = 0; i < interior.walls.length * 2 && !isPlaced && (must.includes(model) || n >= firstExtra); i++) {
			// what is extra is never put in the way
			const isLastResort = i >= interior.walls.length && n < firstExtra;
			const wall = interior.walls[i % interior.walls.length];
			const length = wallLength(wall);
			const off = (WallThickness + Gap) * scale;

			for (let s = width / 2 + Gap * scale; s <= length - width / 2 - Gap * scale && !isPlaced; s += SearchStep * scale) {
				const t = s / length;

				isPlaced = tryAt(
					wall.ax + (wall.bx - wall.ax) * t + wall.inX * off, wall.az + (wall.bz - wall.az) * t + wall.inZ * off,
					wall.inX, wall.inZ, isLastResort
				);
				yield;
			}
		}
	}

	return items;
}
