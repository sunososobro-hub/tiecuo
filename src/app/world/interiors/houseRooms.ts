import {OpenedBuilding, WallThickness} from "./openBuilding";
import {finish} from "~/lib/steps";
import {BackRooms, Furniture, furnishInSteps, GroundRooms, UpperRooms} from "./furnish";
import {StepsSlack} from "./houseWalls";
import planRooms, {isHome} from "./roomPlan";
import {coverFloor, Flight, getCorners, getStairArea, getStrip, House, isInRing, Landing, Partition, Point, Side} from "./housePlan";

// Fills the rooms of a planned house (housePlan.ts) with furniture, every room by itself

const StairEnd = 1.5;

type Door = OpenedBuilding['door'];

/** The floor in front of a doorway, on both sides of the wall */
function getThreshold({ax, az, bx, bz, from, to}: Partition, unit: number): Point[] {
	const l = Math.hypot(bx - ax, bz - az);
	const [dx, dz] = [(bx - ax) / l, (bz - az) / l];
	const at = (s: number, out: number): Point => [ax + dx * s - dz * out, az + dz * s + dx * out];
	const clear = Landing * unit;

	return [at(from, -clear), at(to, -clear), at(to, clear), at(from, clear)];
}

/** More room at the ends of the stairs than a wall has to leave: one comes up there and turns round */
const getStairEnds = (flight: Flight, unit: number): Point[] => (
	getStrip(flight, -StairEnd * unit, flight.run + StairEnd * unit, -flight.width / 2, flight.width / 2)
);

/** One room as furnish.ts wants it. Its walls start as far behind what one sees as those of an opened building */
function getRoom({storeys, flights, unit}: House, level: number, index: number, door: Door, avoided: number[][][]): OpenedBuilding {
	const {rooms, partitions, floorHeight, ceilingHeight} = storeys[level];
	const sides = rooms[index];

	return {
		walls: sides.map(({ax, az, bx, bz, inX, inZ, inset}) => {
			const back = WallThickness * unit - inset;

			return {ax: ax - inX * back, az: az - inZ * back, bx: bx - inX * back, bz: bz - inZ * back, inX, inZ};
		}),
		floor: coverFloor(getCorners(sides)),
		taken: [...partitions.map(p => getThreshold(p, unit)), ...flights.slice(0, 1).flatMap(f => [getStairArea(f, unit), getStairEnds(f, unit)])],
		avoided, vertices: [], floorHeight, ceilingHeight, door
	};
}

/** Square meters */
function getArea(sides: Side[], unit: number): number {
	const ring = getCorners(sides);

	return Math.abs(ring.reduce((sum, [x, z], i) => {
		const [nx, nz] = ring[(i + 1) % ring.length];

		return sum + (x * nz - nx * z) / 2;
	}, 0)) / unit ** 2;
}

/** As in FreeControlsNavigator, on the map */
const BodyRadius = 0.4;
/** What stands in a room leaves a way this much wider on both sides: just as wide as the person is too narrow to find */
const Spare = 0.08;
const Cell = 0.2;
/** So many places of a room are looked at in one step */
const CellsAtOnce = 32;

/** Whether a point is this far from a line. Asked for every place of a room and every line in it (#711) */
function isOff(x: number, z: number, ax: number, az: number, bx: number, bz: number, distance: number): boolean {
	if ((ax < bx ? ax : bx) > x + distance || (ax < bx ? bx : ax) < x - distance ||
		(az < bz ? az : bz) > z + distance || (az < bz ? bz : az) < z - distance) {
		return true;
	}

	const dx = bx - ax, dz = bz - az;
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t) >= distance;
}

/** The places in a room that one comes from or goes to: doorways, and both ends of the stairs */
function getStops({flights: [flight], storeys, unit}: House, level: number, sides: Side[], door: Door): Point[] {
	const stops = sides.flatMap(({ax, az, bx, bz, inX, inZ, gaps, isPartition}) => (
		gaps.filter(gap => gap.kind === 'door' && isPartition).map(({from, to}): Point => {
			const s = (from + to) / 2 / Math.hypot(bx - ax, bz - az);

			return [ax + (bx - ax) * s + inX * 0.5 * unit, az + (bz - az) * s + inZ * 0.5 * unit];
		})
	));

	if (door) {
		stops.push([door.x + door.inX * unit, door.z + door.inZ * unit]);
	}

	if (flight) {
		const landing = Landing / 2 * unit;
		const ends = [...level < storeys.length - 1 ? [-landing] : [], ...level > 0 ? [flight.run + landing] : []];
		const points = ends.map((end): Point => [flight.x + flight.upX * end, flight.z + flight.upZ * end]);

		stops.push(...points.filter(([x, z]) => isInRing(x, z, getCorners(sides))));
	}

	return stops;
}

/** Can one walk from each of the stops to all others, past what stands in the room? */
function *isPassable({flights: [flight], unit}: House, sides: Side[], furniture: Furniture[], stops: Point[]): Generator<void, boolean> {
	const ring = getCorners(sides);
	const [minX, minZ] = [0, 1].map(k => Math.min(...ring.map(p => p[k])));
	const [maxX, maxZ] = [0, 1].map(k => Math.max(...ring.map(p => p[k])));
	const [columns, rows] = [Math.ceil((maxX - minX) / Cell), Math.ceil((maxZ - minZ) / Cell)];
	// The rail at the ends of the steps stands a little out into the room (houseWalls.ts)
	const steps = flight && getStrip(flight, 0, flight.run, -flight.width / 2, flight.width / 2 + StepsSlack * unit);
	const lines = [...furniture.map(f => f.corners), ...steps ? [steps] : []]
		.flatMap(corners => corners.map((a, i) => [a, corners[(i + 1) % corners.length]]));
	const isFree = (i: number, j: number): boolean => {
		const [x, z] = [minX + i * Cell, minZ + j * Cell];

		return isInRing(x, z, ring) && !(steps && isInRing(x, z, steps)) &&
			sides.every(({ax, az, bx, bz}) => isOff(x, z, ax, az, bx, bz, BodyRadius)) &&
			lines.every(([a, b]) => isOff(x, z, a[0], a[1], b[0], b[1], BodyRadius + Spare)) &&
			!furniture.some(f => isInRing(x, z, f.corners as Point[]));
	};
	const known = new Map<number, boolean>();
	const check = (i: number, j: number): boolean => {
		const key = i * 10000 + j;

		if (!known.has(key)) {
			known.set(key, i >= 0 && j >= 0 && i <= columns && j <= rows && isFree(i, j));
		}

		return known.get(key);
	};
	const findStart = ([x, z]: Point): number[] | undefined => {
		const [i, j] = [Math.round((x - minX) / Cell), Math.round((z - minZ) / Cell)];
		const near = [0, 1, -1, 2, -2].flatMap(di => [0, 1, -1, 2, -2].map(dj => [i + di, j + dj]))
			.sort((a, b) => Math.hypot(a[0] - i, a[1] - j) - Math.hypot(b[0] - i, b[1] - j));

		return near.find(([a, b]) => check(a, b) && Math.hypot(a - i, b - j) * Cell < 0.5 * unit);
	};
	const starts: number[][] = [];

	for (const stop of stops) {
		const start = findStart(stop);

		if (!start) {
			return false;
		}

		starts.push(start);
		yield;
	}

	const reached = new Set([starts[0].join()]);
	const queue = [starts[0]];
	let count = 0;

	for (const [i, j] of queue) {
		if (count++ % CellsAtOnce === 0) {
			yield;
		}

		for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
			if (!reached.has(`${a},${b}`) && check(a, b)) {
				reached.add(`${a},${b}`);
				queue.push([a, b]);
			}
		}
	}

	return starts.every(o => reached.has(o.join()));
}

/** Leaves out what was put in last until every door of the room can be reached */
function *clearWays(house: House, sides: Side[], furniture: Furniture[], stops: Point[]): Generator<void, Furniture[]> {
	const left = [...furniture];

	while (left.length && stops.length && !(yield* isPassable(house, sides, left, stops))) {
		left.pop();
	}

	return left;
}

function *furnishStorey(
	house: House, level: number, seed: number, door: Door, avoided: number[][][] = []
): Generator<void, Furniture[]> {
	const all: Furniture[] = [];
	const {rooms} = house.storeys[level];
	const fronts = rooms.map(sides => level === 0 && isInRing(door.x + door.inX, door.z + door.inZ, getCorners(sides)));
	const areas = rooms.map(sides => getArea(sides, house.unit));
	const ground = house.storeys[0].rooms.reduce((sum, sides) => sum + getArea(sides, house.unit), 0);
	const [flight] = level > 0 ? house.flights : [];
	const middle = flight && getStrip(flight, flight.run / 2, flight.run / 2, 0, 0)[0];
	const stairs = middle ? rooms.findIndex(sides => isInRing(middle[0], middle[1], getCorners(sides))) : -1;
	const planned = isHome(house.storeys.length, ground) ? planRooms(areas, level, fronts.indexOf(true), stairs) : null;

	for (const [i, sides] of rooms.entries()) {
		const isFront = fronts[i];
		const kinds = planned ? [planned[i]] : level > 0 ? UpperRooms : isFront ? GroundRooms : BackRooms;
		// neighboring rooms must not start from neighboring numbers: their first draws are alike
		const own = (seed + (level * 31 + i) * 15485863) % 2147483646;

		const furniture = yield* furnishInSteps(
			getRoom(house, level, i, isFront ? door : null, isFront ? avoided : []), own, house.unit, kinds
		);

		// the bathroom of a home is small: a cart or a locker besides the shower leaves nobody room to be down in it
		const fitting = planned?.[i] === '浴室' ? furniture.filter(f => f.model === 'shower_stall') : furniture;

		all.push(...yield* clearWays(house, sides, fitting, getStops(house, level, sides, isFront ? door : null)));
	}

	return all;
}

/** @param avoided where there should be nothing if there is room elsewhere: behind the shutter */
export const furnishGroundInSteps = (house: House, seed: number, door: Door, avoided?: number[][][]): Generator<void, Furniture[]> => (
	furnishStorey(house, 0, seed, door, avoided)
);

/** Only for a house that somebody goes into: there are many, and nobody looks into them from the street */
export function *furnishUpstairsInSteps(house: House, seed: number, door: Door): Generator<void> {
	for (const [level, storey] of house.storeys.entries()) {
		if (level > 0) {
			storey.furniture = yield* furnishStorey(house, level, seed, door);
		}
	}
}

export const furnishUpstairs = (house: House, seed: number, door: Door): void => finish(furnishUpstairsInSteps(house, seed, door));
