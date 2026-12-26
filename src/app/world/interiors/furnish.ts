import {isOnFloor, OpenedBuilding, RoomWall, WallThickness} from "./openBuilding";
// The same room types and sizes as the sample street's houses
import {createRandom, ROOMS, SIZES} from "../../../street/interior";

// What stands on an opened ground floor: a room type and furniture against the walls, decided by the building's seed.
// Pure data in the tile's map units, so it can be tested without a renderer

export const GroundRooms = ['雜貨店', '服飾店', '小吃店', '倉庫', '客廳', '臥室', '廚房', '書房'];

/** Behind the shop or the living room, and upstairs */
export const BackRooms = ['廚房', '儲藏室', '浴室'];
export const UpperRooms = ['臥室', '臥室', '客廳', '書房', '浴室', '儲藏室'];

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
}

const Gap = 0.05;
const Tries = 80;
const MayChance = 0.55;
/** A room this much bigger, in square meters, gets the optional furniture once more */
const BigRoom = 60;
/** Kept free inside the door: the open leaf and the way in, meters */
const EntranceHalfWidth = 1.5;
const EntranceDepth = 2.4;

/** Do two rectangles overlap: separating axes along their sides */
function overlaps(a: number[][], b: number[][]): boolean {
	return [a, b].every(shape => [0, 1].every(i => {
		const nx = shape[i + 1][1] - shape[i][1];
		const nz = shape[i][0] - shape[i + 1][0];
		const range = (points: number[][]): number[] => {
			const d = points.map(([x, z]) => x * nx + z * nz);

			return [Math.min(...d), Math.max(...d)];
		};
		const [a0, a1] = range(a);
		const [b0, b1] = range(b);

		return a0 < b1 && b0 < a1;
	}));
}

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
 */
export default function furnish(interior: OpenedBuilding, seed: number, scale: number, rooms: string[] = GroundRooms): Furniture[] {
	const random = createRandom(seed);
	const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
	const room = pick(rooms);
	const [must, may] = (ROOMS as unknown as Record<string, string[][]>)[room];
	const area = interior.floor.reduce((sum, [a, b, c]) => (
		sum + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
	), 0) / scale ** 2;
	const optional = area > BigRoom ? [...may, ...may] : may;
	const wanted = [...must, ...optional.filter(() => random() < MayChance)];
	const {door} = interior;
	const entrance = door && rectangle(door.x, door.z, door.inX, door.inZ, EntranceHalfWidth * scale, EntranceDepth * scale);
	const items: Furniture[] = [];
	const total = interior.walls.reduce((sum, wall) => sum + wallLength(wall), 0);
	const headroom = interior.ceilingHeight - interior.floorHeight;

	for (const model of wanted) {
		const [width, depth, height] = (SIZES as Record<string, number[]>)[model].map(v => v * scale);

		if (height > headroom) {
			continue;
		}

		for (let attempt = 0; attempt < Tries; attempt++) {
			let at = random() * total;
			const wall = interior.walls.find(w => (at -= wallLength(w)) < 0) ?? interior.walls[0];
			const length = wallLength(wall);

			if (length < width + Gap * 2) {
				continue;
			}

			const t = (width / 2 + Gap + random() * (length - width - Gap * 2)) / length;
			const off = (WallThickness + Gap) * scale;
			const x = wall.ax + (wall.bx - wall.ax) * t + wall.inX * off;
			const z = wall.az + (wall.bz - wall.az) * t + wall.inZ * off;
			const corners = rectangle(x, z, wall.inX, wall.inZ, width / 2, depth);

			if (!fits(corners, interior, scale) || entrance && overlaps(corners, entrance) ||
				[...items.map(o => o.corners), ...interior.taken ?? []].some(o => overlaps(corners, o))) {
				continue;
			}

			items.push({
				model,
				room,
				x: x + wall.inX * depth / 2,
				z: z + wall.inZ * depth / 2,
				heading: Math.atan2(wall.inX, wall.inZ),
				corners,
				height
			});
			break;
		}
	}

	return items;
}
